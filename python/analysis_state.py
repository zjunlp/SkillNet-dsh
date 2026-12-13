"""Shared analysis configuration, cache keys and snapshot state."""

import json
import os
import tempfile
from contextlib import suppress
from pathlib import Path
from time import sleep

from skillnet_ai.core.config import model_endpoint
from skillnet_ai.core.models import AnalysisOptions
from skillnet_ai.core.prompts import PROFILE_VERSION, RELATION_VERSION

from embedding import EmbeddingEndpoint
from host_protocol import host_client


DEFAULT_LOCALE = 'zh-CN'


def output_locale(request):
    return 'en-US' if request.get('outputLocale') == 'en-US' else DEFAULT_LOCALE


def language_guide(locale):
    if locale == 'en-US':
        return ('Write skill profiles, use cases, relationship explanations and reasons for unrelated pairs in English, '
                'regardless of the source language. Preserve identifiers, tool names, API names, commands, filenames, '
                'schema keys, enum values and evidence line numbers.')
    return (
        '即使技能源码是英文，技能画像、使用场景、关系说明和无关系的理由也请用简体中文撰写。'
        '保持技能标识、工具名、API 名、命令和文件名原样，按 schema 保留字段名、枚举值和证据行号。')


def save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = None
    try:
        with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, prefix='.skillnet-',
                                         suffix='.tmp', delete=False) as stream:
            temporary = Path(stream.name)
            json.dump(value, stream, ensure_ascii=False)
        for attempt in range(3):
            try:
                os.replace(temporary, path)
                return
            except PermissionError:
                if os.name != 'nt' or attempt == 2:
                    raise
                sleep(0.05 * (attempt + 1))
    finally:
        if temporary is not None:
            with suppress(OSError):
                temporary.unlink(missing_ok=True)


def pointer(index):
    path = index / 'CURRENT'
    if path.exists():
        return path.read_text(encoding='utf-8')
    flat = index / 'graph.json'
    return f'flat:{flat.stat().st_mtime_ns}' if flat.exists() else None


def configuration(request, client, options=None, *, reuse_index=False):
    if not reuse_index and request.get('retrievalMode', 'vector') not in ('auto', 'vector'):
        raise ValueError('建图仅支持自动或向量检索模式。')
    if options is None:
        options = AnalysisOptions(timeout=120)
    embedding = None if reuse_index else EmbeddingEndpoint.from_settings(client.settings)
    selection = request.get('modelSelection')
    settings = host_client({'_host_model': selection}).settings if selection else client.settings
    endpoint = model_endpoint(settings, 'analysis')
    config = {'mode': 'vector', 'model_key': [endpoint.base_url, endpoint.model, options.json_mode, options.reasoning_effort],
              'embedding_key': [embedding.base_url, embedding.model] if embedding else None,
              'profile_version': PROFILE_VERSION, 'relation_version': RELATION_VERSION,
              'candidate_limit': options.candidate_limit, 'output_locale': output_locale(request)}
    return options, embedding, config


def resume_model_key(saved, current):
    # Keep an unfinished run in its original cache namespace. Older builds could store 'off' at index 2.
    if saved == [*current[:2], 'off', *current[3:]]:
        return saved
    return current


def profile_cache_key(model_key, source, locale=DEFAULT_LOCALE):
    return [*model_key, PROFILE_VERSION, locale, source.skill_id, source.content_hash]


def relation_cache_key(model_key, first, second, locale=DEFAULT_LOCALE):
    return [*model_key, PROFILE_VERSION, RELATION_VERSION, locale,
            first.skill_id, first.content_hash, second.skill_id, second.content_hash,
            first.profile.model_dump(), second.profile.model_dump()]
