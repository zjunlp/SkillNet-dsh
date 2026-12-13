"""Isolated model jobs, a reusable library reader, and serial bridged routing."""

import codecs
import contextlib
import importlib.metadata
import os
import json
from pathlib import Path
import sys
import tempfile


def chinese_message(message):
    translations = {
        'Enter an absolute folder path.': '请输入目录的绝对路径。',
        'The selected path is not a directory.': '所选路径不是目录。',
        'A library can contain at most 5,000 skills.': '单个技能库最多支持 5,000 项技能。',
        'Skill sources exceed 20 MB. Choose a smaller library.': '技能源码总大小超过 20 MB，请选择较小的技能库。',
        'Cannot load analysis snapshot; run skillnet analyze again.': '无法加载分析快照，请重新建图。',
        'Analysis exceeds 5,000 skills or 20,000 relationships.': '分析结果超过 5,000 项技能或 20,000 条关系的限制。',
        'The analysis folder and skill library have no skills in common.': '分析目录与当前技能库不匹配。',
        'Analysis must contain unique, nonempty skill identities.': '分析结果中的技能标识必须唯一且非空。',
        'Analysis relation references an unknown skill.': '分析关系引用了不存在的技能。',
        'A relationship must connect two different skills.': '关系必须连接两个不同的技能。',
        'SKILL.md must start with YAML frontmatter (---).': 'SKILL.md 必须以 YAML 元数据区（---）开头。',
        'Unclosed YAML frontmatter.': 'YAML 元数据区未闭合。',
        'Invalid YAML frontmatter.': 'YAML 元数据格式不正确。',
        'Frontmatter must be a YAML mapping.': '元数据区必须使用 YAML 键值格式。',
        'name must be 1–64 lowercase letters/digits with single separating hyphens.': '技能名称应为 1 至 64 个小写字母或数字，可用单个连字符分隔。',
        'name must match the skill directory name.': '技能名称必须与技能目录名一致。',
        'Downloaded skill is invalid: ': '技能未通过结构校验：',
        'description must be a nonempty string of at most 1024 characters.': '技能描述不能为空，且不能超过 1,024 个字符。',
        'dsh truncates catalog descriptions beyond 500 characters.': 'DSH 目录中的技能描述只显示前 500 个字符。',
        'Portable metadata uses string keys and values; vendor metadata may be ignored.': '可移植元数据需使用文本键值，其他格式可能被忽略。',
        'Consider moving conditional detail into references; SKILL.md exceeds 500 lines.': 'SKILL.md 已超过 500 行，建议将详细说明移入参考文件。',
        'Connection error.': '无法连接模型服务，请检查接口地址和网络。',
        'Request timed out.': '模型服务请求超时，请稍后重试。',
        'Skill source exceeds the size limit:': '技能源码超过大小限制：',
        'Empty skill source:': '技能源码为空：',
        'Skill name must be a string:': '技能名称必须是文本：',
    }
    for original, translated in translations.items():
        message = message.replace(original, translated)
    return message


@contextlib.contextmanager
def sdk_output_language(request):
    """Scope SDK 0.1.5's imported prompt constants to one worker operation.

    Workers dispatch requests serially, including the persistent route service.
    The SDK may run its own evaluation threads inside this scope.
    """
    action = request.get('action')
    if request.get('_host_model') or action not in ('create', 'evaluate', 'route'):
        yield
        return

    language = 'English' if request.get('outputLocale') == 'en-US' else 'Simplified Chinese'
    guide = (f'\nWrite descriptions, explanations and reasons in {language}. Preserve schema keys, '
             'enum values, identifiers, paths, commands, quoted source and evidence line numbers.')
    if action == 'route':
        from skillnet_ai.router import explorer
        original = explorer.explorer_prompt
        try:
            explorer.explorer_prompt = lambda *a, **kw: original(*a, **kw) + guide
            yield
        finally:
            explorer.explorer_prompt = original
        return

    if action == 'create':
        from skillnet_ai import creator as module
        guide += f' Write skill instructions in {language} unless the user explicitly requests a different language.'
        names = ('CANDIDATE_METADATA_SYSTEM_PROMPT', 'SKILL_CONTENT_SYSTEM_PROMPT',
                 'GITHUB_SKILL_SYSTEM_PROMPT', 'OFFICE_SKILL_SYSTEM_PROMPT', 'PROMPT_SKILL_SYSTEM_PROMPT')
    else:
        from skillnet_ai import evaluator as module
        names = ('EVALUATION_SYSTEM_PROMPT',)
    originals = {name: getattr(module, name) for name in names}
    try:
        for name, text in originals.items():
            setattr(module, name, text + guide)
        yield
    finally:
        for name, text in originals.items():
            setattr(module, name, text)


def execute(request):
    with sdk_output_language(request):
        return _execute(request)


def _execute(request):
    action = request.get("action")
    if action == "document-preview":
        from document_preview import preview_document
        return preview_document(request)
    if action == "check":
        return describe(request["path"])
    if action == "validate":
        return validate_package(Path(request["path"]))

    from skillnet_ai import SkillNetClient
    from skillnet_ai.core.config import local_checks
    from model_settings import model_settings

    overrides = request.get("_settings", {})
    if action == "status":
        return {"sdk_version": importlib.metadata.version("skillnet-ai")}
    if action in ("settings", "diagnose"):
        settings = model_settings(overrides)
        if action == "diagnose":
            from diagnostics import diagnose
            return diagnose(request, settings)
        checks = local_checks(settings)
        checks["missing"] = [key for key in checks["missing"] if key != "embedding_api_key"]
        fields = settings.public()
        del fields['json_mode'], fields['skillnet_api_url']
        return {"fields": fields, "checks": checks}
    if action == "local-library":
        from library_sources import read_workspace_library

        data = read_workspace_library(request["sourcePath"], request.get("indexPath"))
        if data.get('analysisError'):
            data['analysisError'] = chinese_message(data['analysisError'])
        data['warnings'] = [chinese_message(item) for item in data['warnings']]
        return data
    if action in ("search", "discover"):
        browsing = action == "discover"
        query = "" if browsing else request.get("q", "")
        if not isinstance(query, str) or not browsing and not query.strip():
            raise ValueError("请输入搜索内容。")
        mode = "keyword" if browsing else request.get("mode", "keyword")
        limit = (18 if request.get("diverseBrowse") else 12) if browsing else request.get("limit", 5)
        params = dict(q=query.strip(), mode=mode, limit=limit, category=request.get("category") or None)
        if mode == "keyword":
            params.update(sort_by="stars" if browsing else request.get("sort_by", "relevance"),
                          page=request.get("page", 1), min_stars=request.get("min_stars", 0))
        elif mode == "vector":
            params["threshold"] = request.get("threshold", 0.8)
        else:
            raise ValueError("请选择关键词或语义检索方式。")
        return search_catalog(params, browsing=browsing)
    settings = model_settings(overrides)
    client = SkillNetClient(api_key=settings.api_key, base_url=settings.base_url, model=settings.model,
                            github_token=settings.github_token)
    client.settings = settings
    if action == 'source-status':
        from github_download import check_sources

        return check_sources(client, request.get('urls', []))
    if action == 'analysis-step':
        from conversation_analysis import execute as analysis_step
        return analysis_step(request, client)
    if action == 'analysis-plan':
        from conversation_analysis import plan as analysis_plan
        return analysis_plan(request, client)
    if action == 'review-sample':
        if not request.get('_host_model'):
            raise ValueError('复核小样本需要 DSH 模型。')
        from relation_review import review_sample
        return review_sample(request)
    if action == 'route' and request.get('retrievalMode', 'model') not in ('model', 'vector'):
        raise ValueError('请选择仅使用模型或向量检索模式。')
    if action == "analyze":
        from skillnet_ai import AnalysisOptions
        from graph_build import analyze
        capacity = 8 if request.get('_host_model') else 12
        workers = max(1, min(request.get('max_workers', capacity), capacity))
        options = AnalysisOptions(max_workers=workers, timeout=120, embedding_batch_size=32)
        return analyze(request, client, options)
    if action == "route":
        if request.get('retrievalMode', 'model') == 'vector':
            from skillnet_ai.router.index import load_snapshot
            _, graph = load_snapshot(Path(request['indexPath']))
            if not graph.embedding_model:
                raise ValueError('当前图谱不含向量索引，请更新图谱后重试。')
        if request.get('_host_model'):
            from host_adapter import route
            return route(request, client)
        from skillnet_ai import RouteOptions
        if request.get('retrievalMode', 'model') == 'model':
            from model_mode import route
            from skillnet_ai.core.config import model_endpoint
            return route(request, endpoint=model_endpoint(client.settings, 'explorer'), options=RouteOptions(timeout=300), backend=request.get('backend') or client.settings.explorer_backend)
        from embedding import route_vectors
        result = route_vectors(client, request["query"], index_dir=request["indexPath"], k=request.get("k", 5), backend=request.get("backend") or client.settings.explorer_backend, options=RouteOptions(timeout=300))
        return result.model_dump(mode="json")
    if action == "create":
        if request.get('_host_model'):
            from host_adapter import create
            return create(request, describe)
        kwargs = {"input_type": request.get("input_type", "prompt"), "output_dir": request["output_dir"]}
        for key in ("prompt", "trajectory_content", "github_url", "office_file"):
            if request.get(key):
                kwargs[key] = request[key]
        if kwargs.get("github_url") and "max_files" in request:
            kwargs["max_files"] = request["max_files"]
        try:
            paths = client.create(**kwargs)
            if not paths:
                raise ValueError('未生成技能草稿，请检查输入内容和模型返回后重试。')
            return {"drafts": [{"path": path, **describe(path)} for path in paths]}
        except Exception as exc:
            partial = getattr(exc, "created_paths", [])
            if not partial:
                raise
            from skillnet_ai.core.config import redact
            return {"drafts": [{"path": path, **describe(path)} for path in partial], "warning": chinese_message(redact(str(exc), *request_secrets(overrides)))}
    if action == "evaluate":
        if request.get('_host_model'):
            from host_adapter import evaluate
            return evaluate(request)
        result = client.evaluate(request["path"], max_workers=2, cache_dir=request["cache_dir"], json_mode="auto")
        if request.get("injectionDetails", True) and result.get("prompt_injection_scan"):
            from injection_details import describe_findings
            describe_findings(result["prompt_injection_scan"])
        return result
    if action == "inspect":
        from github_download import download_skill

        url = request.get("url")
        if not isinstance(url, str) or not url:
            raise ValueError("请选择技能来源链接。")
        # target_dir is supplied only by the host's owned staging service.
        if request.get("target_dir"):
            return describe(download_skill(client, url, request["target_dir"]), url)
        with tempfile.TemporaryDirectory(prefix="dsh-skillnet-preview-") as temporary:
            return describe(download_skill(client, url, temporary), url)
    if action == "file":
        root = Path(request["path"]).resolve()
        relative = request.get("file", "")
        file = (root / relative).resolve()
        if not relative or file == root or not file.is_relative_to(root) or not file.is_file():
            raise ValueError("请选择技能包内的文件。")
        with file.open("rb") as stream:
            raw = stream.read(256 * 1024 + 1)
        truncated = len(raw) > 256 * 1024
        try:
            text = codecs.getincrementaldecoder("utf-8-sig")().decode(raw[:256 * 1024], final=not truncated)
            if "\x00" in text:
                raise UnicodeError()
        except UnicodeError:
            return {"file": relative, "binary": True, "text": "", "truncated": truncated}
        return {"file": relative, "binary": False, "text": text, "truncated": truncated}
    raise ValueError("未知的 SkillNet 操作。")


def validate_package(root):
    from skill_validation import validate_utf8_skill
    validation = validate_utf8_skill(root)
    for key in ('errors', 'warnings'):
        validation[key] = [chinese_message(message) for message in validation[key]]
    return validation


def describe(root, url=None):
    from skillnet_ai.core.validation import parse_frontmatter

    root = Path(root)
    validation = validate_package(root)
    try:
        source = (root / "SKILL.md").read_text(encoding="utf-8-sig")
    except (OSError, UnicodeError):
        source = ""
    try:
        metadata = parse_frontmatter(source)
    except ValueError:
        if validation["valid"]:
            raise
        metadata = {}
    return {
        "url": url,
        "name": root.name,
        "source": source,
        "metadata": metadata,
        "files": sorted(p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()),
        "validation": validation,
    }


def search_catalog(params, *, browsing):
    from requests.exceptions import HTTPError, Timeout
    from skillnet_ai.core.config import DEFAULT_SEARCH_URL
    from skillnet_ai.core.models import SearchResponse
    from skillnet_ai.searcher import SkillNetSearcher

    # SDK 0.1.5 search() caps vector requests at 50 and discards keyword totals.
    # Reuse its HTTP session and response model for both catalog modes.
    keyword = params["mode"] == "keyword"
    limit = params["limit"]
    page = params.get("page", 1)
    maximum = 50 if keyword else 100
    if not 1 <= limit <= maximum or page < 1 or not 0 <= params.get("threshold", 0.8) <= 1:
        raise ValueError(f"Use limit 1–{maximum}, page >= 1 and threshold 0–1.")
    searcher = SkillNetSearcher(skillnet_api_url=DEFAULT_SEARCH_URL)
    url = f"{searcher.skillnet_api_url}/v1/search"
    with searcher.session as session:
        timeouts = (12, 15) if browsing else (15,)
        for attempt, timeout in enumerate(timeouts, start=1):
            try:
                response = session.get(url, params=params, timeout=timeout)
                response.raise_for_status()
                break
            except (Timeout, HTTPError) as error:
                if not browsing or isinstance(error, HTTPError) and (
                    error.response is None or error.response.status_code not in (502, 503, 504)
                ):
                    raise
                if attempt == len(timeouts):
                    raise RuntimeError('SkillNet 目录服务响应超时，请稍后重试。') from error

        payload = response.json()
    # SDK 0.1.5 assigns a default total when metadata is absent. Only expose a count received from the service.
    total = None
    if keyword:
        meta = payload.get("meta") or {}
        total = meta.pop("total", None)
        payload["meta"] = meta
    result = SearchResponse.model_validate(payload)
    if not result.success:
        raise RuntimeError("Search API returned success=False; this is not an empty result.")
    minimum = (page - 1) * limit + len(result.data) if result.data else 0
    return {
        "query": params["q"], "mode": params["mode"], "page": page, "limit": limit,
        "skills": [item.model_dump(mode="json") for item in result.data],
        **({"total": total} if type(total) is int and total >= minimum else {}),
        **({"browse": True} if browsing else {}),
    }


def request_secrets(overrides):
    return [overrides[key] for key in ('api_key', 'explorer_api_key', 'embedding_api_key', 'github_token')
            if isinstance(overrides.get(key), str)]


def write_result(result, output, *, library=False):
    if library and result["ok"] and result["data"]["graph"]:
        data = result["data"]
        current = {skill["id"]: skill["source"] for skill in data["source"]["skills"]}
        for skill in data["graph"]["skills"]:
            if current.get(skill["skill_id"]) == skill["source"]:
                del skill["source"]
                data["sharedSourceText"] = True
    wire = json.dumps(result, ensure_ascii=False, separators=(",", ":"))
    if library:
        if len(wire.encode("utf-8")) > 48 * 1024 * 1024:
            result = {"ok": False, "data": None, "error": {"type": "ValueError",
                      "message": "技能库读取结果过大。请选择较小的技能库。"}}
            wire = json.dumps(result, ensure_ascii=False)
        elif len(wire) > 1024 * 1024:
            for start in range(0, len(wire), 1024 * 1024):
                part = wire[start:start + 1024 * 1024]
                print(json.dumps({"type": "local-library-part", "text": part}, ensure_ascii=False), file=output, flush=True)
            wire = '{"type":"local-library-end"}'
    print(wire, file=output, flush=True)


def response_message(exc, secrets):
    if isinstance(exc, ModuleNotFoundError):
        name = exc.name if exc.name and all(part.isidentifier() for part in exc.name.split('.')) else '未知模块'
        return f"SkillNet Python 环境缺少依赖：{name}。请重新检查运行环境。"
    try:
        from skillnet_ai.core.config import redact
        return chinese_message(redact(str(exc), *secrets))
    except Exception:
        return f"SkillNet 后端操作失败（{type(exc).__name__}）。请检查 Python 运行环境。"


def respond(line, local_service=False, route_service=False, output=None):
    secrets = []
    library = False
    try:
        request = json.loads(line)
        if not isinstance(request, dict):
            raise ValueError("请求参数必须是 JSON 对象。")
        if isinstance(request.get("_settings"), dict):
            secrets = request_secrets(request["_settings"])
        if local_service and request.get('action') not in ('local-library', 'settings', 'check', 'validate', 'analysis-plan', 'document-preview'):
            raise ValueError('这个进程仅支持 SkillNet 本地操作。')
        if request.get('action') == 'local-library':
            library = local_service
            request = {key: request[key] for key in ('action', 'sourcePath', 'indexPath') if key in request}
        if route_service and (request.get('action') != 'route' or not request.get('_host_model')):
            raise ValueError('这个进程仅支持当前 DSH 模型的技能路由。')
        with contextlib.redirect_stdout(sys.stderr):
            data = execute(request)
        result = {"ok": True, "data": data, "error": None}
    except Exception as exc:
        result = {
            "ok": False,
            "data": None,
            "error": {"type": type(exc).__name__, "message": response_message(exc, secrets)},
        }
    write_result(result, output or sys.stdout, library=library)
    return 0 if result["ok"] else 1


def normalize_proxy_bypass():
    # httpx expects a bare IPv6 loopback address in NO_PROXY.
    for name in ('NO_PROXY', 'no_proxy'):
        if name in os.environ:
            hosts = os.environ[name].split(',')
            os.environ[name] = ','.join('::1' if host.strip() == '[::1]' else host for host in hosts)


def main():
    from host_protocol import set_output

    normalize_proxy_bypass()
    local = '--local-service' in sys.argv[1:]
    route = '--route-service' in sys.argv[1:]
    sys.stdout.flush()
    with os.fdopen(os.dup(1), 'w', encoding='utf-8', newline='\n', buffering=1) as output:
        os.dup2(2, 1)
        set_output(output)
        if local or route:
            while line := sys.stdin.readline():
                respond(line, local_service=local, route_service=route, output=output)
            return 0
        return respond(sys.stdin.readline(), output=output)


if __name__ == "__main__":
    raise SystemExit(main())
