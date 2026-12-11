"""Explicit, bounded checks. Return status only, never raw network errors."""

from concurrent.futures import ThreadPoolExecutor
from importlib.metadata import version
from pathlib import Path
from time import monotonic
import sys

import requests
from openai import APIConnectionError, APIStatusError, APITimeoutError, OpenAI
from skillnet_ai import SkillNetClient
from skillnet_ai.core.config import DEFAULT_SEARCH_URL, model_endpoint, resolve_settings

from analysis_cache import normalize_vectors, valid_vector
from embedding import EmbeddingEndpoint

FREE_CHECKS = ("environment", "catalog", "github")


def environment():
    return {"python": sys.executable, "pythonVersion": ".".join(map(str, sys.version_info[:3])),
            "sdkVersion": version("skillnet-ai"), "venv": Path(sys.prefix) != Path(sys.base_prefix)}


def github(settings):
    token = settings.github_token
    headers = {"Accept": "application/vnd.github+json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    response = requests.get("https://api.github.com/rate_limit", headers=headers, timeout=7, allow_redirects=False)
    response.raise_for_status()
    quota = response.json()["resources"]["core"]
    return {"remaining": int(quota["remaining"]), "limit": int(quota["limit"]),
            "resetAt": int(quota["reset"]) * 1000, "authenticated": bool(token)}


def model(kind, settings):
    try:
        endpoint = EmbeddingEndpoint.from_settings(settings) if kind == "embedding" else model_endpoint(settings, "analysis")
    except ValueError:
        return {"ok": False, "message": "请填写向量模型的接口地址和模型名称。" if kind == "embedding" else "请先保存完整的接口设置。"}
    connection = (endpoint.client(timeout=9, max_retries=0) if kind == "embedding" else
                  OpenAI(api_key=endpoint.api_key.get_secret_value(), base_url=endpoint.base_url, timeout=9, max_retries=0))
    with connection as client:
        if kind == "embedding":
            try:
                data = client.embeddings.create(model=endpoint.model, input="ping")
            except ValueError:
                return {"ok": False, "message": "接口未返回向量。"}
            vector = getattr(data.data[0], 'embedding', None) if getattr(data, 'data', None) else None
            if not vector:
                return {"ok": False, "message": "接口未返回向量。"}
            if not valid_vector(vector):
                return {"ok": False, "message": "接口返回的向量格式无效。"}
            try:
                normalize_vectors([vector])
            except ValueError:
                return {"ok": False, "message": "接口返回的向量格式无效。"}
            return {"dimensions": len(vector)}
        data = client.chat.completions.create(model=endpoint.model, messages=[{"role": "user", "content": "Reply OK."}],
                                              max_tokens=8)
        choice = data.choices[0] if getattr(data, 'choices', None) else None
        content = getattr(getattr(choice, 'message', None), 'content', None)
        if not isinstance(content, str) or not content.strip():
            return {"ok": False, "message": "接口未返回文本。"}
        return {}


def diagnose(request, settings=None):
    allowed = {*FREE_CHECKS, 'embedding', 'llm'}
    checks = list(dict.fromkeys(check for check in request.get('checks', FREE_CHECKS) if check in allowed))
    settings = settings or resolve_settings()

    def run(check):
        started = monotonic()
        try:
            if check == "environment":
                data = environment()
            elif check == "catalog":
                SkillNetClient(skillnet_api_url=DEFAULT_SEARCH_URL).search("pdf", mode="keyword", limit=1)
                data = {}
            elif check == "github":
                data = github(settings)
            else:
                data = model(check, settings)
            return {"ok": True, **data, "ms": round((monotonic() - started) * 1000)}
        except (requests.Timeout, APITimeoutError):
            return {"ok": False, "message": "连接超时。"}
        except (requests.HTTPError, APIStatusError) as error:
            status = getattr(error.response, "status_code", None)
            message = {
                401: "认证失败，请检查 API 密钥是否正确。",
                403: "访问受限，请检查密钥权限或账号状态。",
                404: "接口地址或模型名称不存在，请检查后重试。",
                429: "请求过于频繁或额度不足，请稍后重试。",
            }.get(status, "服务返回错误。")
            return {"ok": False, "message": message}
        except (requests.RequestException, APIConnectionError):
            return {"ok": False, "message": "无法连接，请检查地址和网络。"}
        except Exception:
            return {"ok": False, "message": "检查未完成，请检查设置后重试。"}

    if len(checks) < 2:
        return {check: run(check) for check in checks}
    with ThreadPoolExecutor(max_workers=len(checks)) as pool:
        return dict(zip(checks, pool.map(run, checks), strict=True))
