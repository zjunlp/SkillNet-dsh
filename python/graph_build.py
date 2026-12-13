"""Build SDK-compatible snapshots using either the DSH host or a configured API."""
import json
import re
import shutil
import sqlite3
import tempfile
from collections import Counter
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from contextlib import ExitStack, closing
from email.utils import parsedate_to_datetime
from itertools import islice
from math import ceil, isfinite
from pathlib import Path
from random import random
from threading import Condition, Event, Lock
from time import monotonic, sleep, time
from urllib.parse import unquote

import numpy as np
from openai import APIConnectionError, APIStatusError, OpenAI
from skillnet_ai import analyzer as sdk
from skillnet_ai.core.config import model_endpoint
from skillnet_ai.core.library import load_snapshot, validate_snapshot_evidence
from skillnet_ai.core.models import AnalyzedSkill, GraphSnapshot, SkillProfile
from skillnet_ai.core.prompts import PROFILE_PROMPT
from skillnet_ai.router.index import build_bm25
from skillnet_ai.router.wiki import materialize_wiki, numbered

from analysis_cache import (cached_judgment, cached_profile, cached_vector, is_corrupt,
                            normalize_vectors, open_cache, valid_vector)
from analysis_state import (language_guide, output_locale, configuration, pointer, profile_cache_key,
                            relation_cache_key, resume_model_key, save)
from embedding import batch_vectors
from host_protocol import ANALYSIS_HOST_TIMEOUT_MS, AnalysisRateLimitError, host_result, progress_frame
from library_sources import read_analysis_sources
from model_response import RejectedOutput, structured_host_response
from prompts import RELATION_BATCH_OBJECT_SYSTEM, relation_system
from relation_review import check_phase_failures, prefill_relations


def api_client(endpoint, timeout, max_retries=0):
    return OpenAI(api_key=endpoint.api_key.get_secret_value(), base_url=endpoint.base_url,
                  timeout=timeout, max_retries=max_retries)


class BuildProgress:
    def __init__(self, start, emit=progress_frame):
        self.start, self.emit = start, emit
        self.lock = Lock()
        self.message = '正在规划建图'
        self.detail = dict(stage='planning', totalSkills=0, profilesDone=0, profilesCached=0,
                           profilesGenerated=0, profilesFailed=0)
        self.last_report = -float('inf')
        self.skipped = 0

    def update(self, message=None, *, increments=None, throttle=False, **detail):
        with self.lock:
            if message:
                self.message = message
            self.detail.update(detail)
            for field, amount in (increments or {}).items():
                self.detail[field] = self.detail.get(field, 0) + amount
            now = monotonic()
            self.skipped += 1
            last_profile = self.detail['profilesDone'] + self.detail['profilesFailed'] >= self.detail['totalSkills']
            if throttle and not last_profile and self.skipped < 10 and now - self.last_report < 0.2:
                return
            self.last_report, self.skipped = now, 0
            self.emit(self.message, {**self.detail, 'elapsedSeconds': round(max(0, now - self.start), 1)})


def retry_after(error):
    value = error.response.headers.get('retry-after') if isinstance(error, APIStatusError) else None
    if value is not None:
        try:
            seconds = float(value)
            if isfinite(seconds) and seconds >= 0:
                return seconds
        except (TypeError, ValueError):
            try:
                return max(0, parsedate_to_datetime(value).timestamp() - time())
            except (ValueError, OverflowError, OSError):
                pass
    return None


def transient_api_error(error):
    return isinstance(error, APIConnectionError) or error.status_code in (408, 429, 500, 502, 503, 504)


def transient_delay(attempt, suggested, jitter):
    return suggested if suggested is not None else min(8, 0.5 * 2 ** (attempt - 1)) * (1 + jitter())


class AdaptivePacer:
    def __init__(self, max_capacity, *, on_state=None, now=monotonic, wait=None, max_attempts=6,
                 retry_budget=120, retry_after_limit=120, jitter=random):
        self.condition = Condition()
        self.maximum = self.soft_ceiling = max_capacity
        self.capacity = min(2, max_capacity)
        self.on_state, self.now = on_state, now
        self.wait = wait or self.condition.wait
        self.max_attempts, self.retry_budget = max_attempts, retry_budget
        self.retry_after_limit, self.jitter = retry_after_limit, jitter
        self.warmed = False
        self.active = self.successes = self.serial_failures = self.cooldowns = self.generation = 0
        self.cooldown_until = 0
        self.last_start = -float('inf')
        self.stopped = None
        self.publish()

    def publish(self):
        if self.on_state:
            self.on_state(concurrency=self.capacity if self.warmed else 1, maxConcurrency=self.maximum,
                          softCeiling=self.soft_ceiling,
                          rateLimitWaitSec=max(0, ceil(self.cooldown_until - self.now())))

    def call(self, operation, *, request_timeout=None):
        deadline = None
        last_error = None
        for attempt in range(1, self.max_attempts + 1):
            delay_local = None
            with self.condition:
                while True:
                    if self.stopped:
                        raise self.stopped
                    budget = None if deadline is None else deadline - self.now()
                    if budget is not None and budget <= 0:
                        raise last_error
                    capacity = self.capacity if self.warmed else 1
                    if self.active >= capacity:
                        self.condition.wait(budget)
                        continue
                    remaining = max(self.cooldown_until, self.last_start + (1.5 if capacity == 1 else 0.2)) - self.now()
                    if remaining > 0:
                        if budget is not None and remaining >= budget:
                            raise last_error
                        self.wait(remaining)
                        continue
                    self.active += 1
                    self.last_start, generation = self.now(), self.generation
                    if self.cooldown_until:
                        self.cooldown_until = 0
                        self.publish()
                    break
            if deadline is None:
                deadline = self.now() + max(self.retry_budget, request_timeout or 0)
            try:
                remaining = deadline - self.now()
                if remaining <= 0:
                    raise ValueError('模型请求超过总时限。') from last_error
                result = operation() if request_timeout is None else operation(min(request_timeout, remaining))
            except (APIStatusError, APIConnectionError) as error:
                if not transient_api_error(error):
                    raise
                last_error = error
                delay = retry_after(error)
                limited = isinstance(error, APIStatusError) and error.status_code in (429, 503)
                with self.condition:
                    if self.stopped:
                        raise self.stopped from error
                    if limited and delay is not None and (delay > self.retry_after_limit or delay >= deadline - self.now()):
                        self.stopped = AnalysisRateLimitError('模型服务要求等待时间超过本次重试预算。已保留建图缓存，请稍后重试。')
                        self.cooldown_until = 0
                        self.publish()
                        raise self.stopped from error
                    if not limited:
                        delay_local = transient_delay(attempt, delay, self.jitter)
                    elif generation != self.generation:
                        if delay is not None and self.now() + delay > self.cooldown_until:
                            self.cooldown_until = self.now() + delay
                            self.publish()
                    else:
                        self.soft_ceiling = min(self.soft_ceiling, max(1, capacity - 1))
                        self.capacity = max(1, capacity // 2)
                        self.warmed, self.successes = True, 0
                        self.generation += 1
                        if capacity == 1:
                            self.serial_failures += 1
                        if self.serial_failures >= 4:
                            self.stopped = AnalysisRateLimitError('模型持续限流，已保留完成的建图缓存。稍后可重新点击建图。')
                            self.cooldown_until = 0
                            self.publish()
                            raise self.stopped from error
                        if delay is None:
                            delay = (5, 15, 30, 60)[min(self.cooldowns, 3)]
                        self.cooldowns += 1
                        self.cooldown_until = max(self.cooldown_until, self.now() + delay)
                        self.publish()
                    if attempt == self.max_attempts or (delay_local is not None and (
                            delay_local > self.retry_after_limit or delay_local >= deadline - self.now())):
                        raise
            else:
                with self.condition:
                    if generation == self.generation:
                        self.serial_failures = self.cooldowns = 0
                        if not self.warmed:
                            self.warmed = True
                            self.publish()
                        self.successes += 1
                        if self.capacity < self.maximum and self.successes >= (4 if self.capacity < self.soft_ceiling else 16):
                            self.capacity += 1
                            self.successes = 0
                            self.publish()
                return result
            finally:
                with self.condition:
                    self.active -= 1
                    self.condition.notify_all()
            if delay_local:
                until = self.now() + delay_local
                with self.condition:
                    while not self.stopped and (remaining := until - self.now()) > 0:
                        self.wait(remaining)


def direct_inference(client, endpoint, pacer=None, request_timeout=None):
    formats = ('json_schema', 'json_object', None)
    lock = Lock()
    level = 0

    def infer(request):
        nonlocal level
        while True:
            with lock:
                current = level
            fmt = formats[current]
            system = request['system']
            params = {}
            if fmt:
                params['response_format'] = {'type': fmt}
                if request.get('format') == 'relation-lines':
                    _, row_schema = system.rsplit('\nJSON schema for each line:\n', 1)
                    row = json.loads(row_schema)
                    names = row['properties']['candidate']['enum']
                    schema = {'type': 'object', 'additionalProperties': False, 'required': ['decisions'],
                              '$defs': row['$defs'], 'properties': {'decisions': {
                                  'type': 'object', 'additionalProperties': False, 'required': names,
                                  'properties': {name: row['properties']['decision'] for name in names}}}}
                    system = relation_system(RELATION_BATCH_OBJECT_SYSTEM, request.get('outputLocale')) + '\nJSON schema:\n' + json.dumps(schema, ensure_ascii=False)
                if fmt == 'json_schema':
                    schema = json.loads(system.rsplit('\nJSON schema:\n', 1)[1])
                    params['response_format']['json_schema'] = {'name': 'skillnet', 'schema': schema, 'strict': True}
            messages = [{'role': 'system', 'content': system}, {'role': 'user', 'content': request['prompt']}]
            try:
                def complete(timeout=None):
                    if timeout is not None:
                        return client.chat.completions.create(model=endpoint.model, messages=messages, timeout=timeout, **params)
                    return client.chat.completions.create(model=endpoint.model, messages=messages, **params)

                result = pacer.call(complete, request_timeout=request_timeout) if pacer else complete(request_timeout)
                break
            except APIStatusError as error:
                reason = str(error).lower()
                if not (current + 1 < len(formats) and fmt and error.status_code in (400, 422) and
                        any(key in reason for key in ('response_format', 'json_schema', 'json_object')) and
                        any(term in reason for term in ('unsupported', 'not support', 'not allowed', 'unknown parameter', 'unrecognized'))):
                    raise
                with lock:
                    level = max(level, current + 1)
        if not getattr(result, 'choices', None):
            return {'content': '', 'truncated': False}
        choice = result.choices[0]
        if choice.finish_reason not in ('stop', 'length'):
            raise ValueError(f'模型未正常结束（{choice.finish_reason}）。')
        content = getattr(getattr(choice, 'message', None), 'content', None)
        return {'content': content if isinstance(content, str) else '', 'truncated': choice.finish_reason == 'length'}
    return infer


def embedding_batches(inputs, batch_size):
    batch, size = [], 0
    for text in inputs:
        length = len(text.encode('utf-8'))
        if batch and (len(batch) >= batch_size or size + length > 64_000):
            yield batch
            batch, size = [], 0
        batch.append(text)
        size += length
    if batch:
        yield batch


def embedding_too_large(error):
    if not isinstance(error, APIStatusError):
        return False
    return error.status_code == 413 or (error.status_code == 400 and (
        error.code in ('context_length_exceeded', 'input_too_long', 'batch_size_exceeded') or
        re.search(r'context[_ -]length[_ -]exceeded|maximum context|token limit|'
                  r'(?:input|request|batch)[^\n.]{0,36}(?:too (?:long|large)|size (?:limit|exceeded)|too many tokens)|'
                  r'(?:maximum|max)[^\n.]{0,24}(?:batch size|input length|tokens)', str(error), re.I)))


def fetch_embeddings(client, model, batch, timeout, deadline, cancelled=None):
    for attempt in range(1, 7):
        if cancelled is not None and cancelled.is_set():
            raise ValueError('向量批次已停止。')
        remaining = deadline - monotonic()
        if remaining <= 0:
            raise ValueError('向量请求超过总时限，请稍后重试。已完成的向量缓存保留。')
        try:
            return batch_vectors(client, model, batch, timeout=min(timeout, remaining))
        except (APIStatusError, APIConnectionError) as error:
            if embedding_too_large(error):
                if len(batch) == 1:
                    raise ValueError('单项技能文本超过所配置向量模型的输入限制。请缩短技能画像或选择支持更长输入的模型。') from error
                mid = len(batch) // 2
                return (fetch_embeddings(client, model, batch[:mid], timeout, deadline, cancelled) +
                        fetch_embeddings(client, model, batch[mid:], timeout, deadline, cancelled))
            if attempt == 6 or not transient_api_error(error):
                raise
            delay = transient_delay(attempt, retry_after(error), random)
            if delay > 120 or delay >= deadline - monotonic():
                raise
            if cancelled is None:
                sleep(delay)
            elif cancelled.wait(delay):
                raise ValueError('向量批次已停止。') from error


def build_vectors(skills, endpoint, cache, options, progress=None):
    texts = sdk.embedding_texts(skills)
    inputs = [entry.text for entry in texts]
    prefix = [endpoint.base_url, endpoint.model]
    vectors = {}
    # Use the SDK key format, with one transaction per embedding batch.
    keys = {text: json.dumps([*prefix, text], sort_keys=True) for text in dict.fromkeys(inputs)}
    encoded = {key: text for text, key in keys.items()}
    encoded_keys = list(encoded)
    with closing(sqlite3.connect(cache.path)) as conn:
        for offset in range(0, len(encoded), 128):
            chunk = encoded_keys[offset:offset + 128]
            placeholders = ','.join('?' for _ in chunk)
            for key, value in conn.execute(
                    f"SELECT key, value FROM results WHERE namespace='embedding' AND key IN ({placeholders})", chunk):
                if (vector := cached_vector(value)) is not None:
                    vectors[encoded[key]] = vector
    missing = [text for text in keys if text not in vectors]
    # Use a fresh vector to break ties in a mixed cache. One coherent, fully
    # cached model identity stays offline until it has new text to compare.
    if not missing and len({len(vector) for vector in vectors.values()}) > 1:
        missing = [next(iter(keys))]
        vectors.pop(missing[0])
    reused = set(vectors)
    counts = Counter(inputs)
    if progress:
        hits = sum(counts[text] for text in reused)
        progress.update('正在生成技能向量', stage='vectors', vectorsTotal=len(inputs), vectorsDone=hits, vectorsCached=hits)
    if missing:
        expected_dim = None
        cancelled = Event()
        parallelism = 4
        with endpoint.client(options.timeout, max_retries=0) as client, ThreadPoolExecutor(max_workers=parallelism) as pool:
            def embed(batch):
                deadline = monotonic() + max(120, options.timeout)
                return batch, fetch_embeddings(client, endpoint.model, batch, options.timeout, deadline, cancelled)

            def save_batches(missing):
                nonlocal expected_dim
                batches = embedding_batches(missing, options.embedding_batch_size)
                pending = {pool.submit(embed, batch) for batch in islice(batches, parallelism)}
                try:
                    while pending:
                        completed, pending = wait(pending, return_when=FIRST_COMPLETED)
                        for future in completed:
                            batch, values = future.result()
                            if len(values) != len(batch) or any(not valid_vector(vector) for vector in values):
                                raise ValueError('向量服务返回的数据格式无效，请检查向量模型配置。')
                            expected_dim = expected_dim or len(values[0])
                            if any(len(vector) != expected_dim for vector in values):
                                raise ValueError('向量服务在同一次建图中返回了不同维度。请固定向量模型和输出维度后重试。')
                            normalize_vectors(values)
                            write_vectors(batch, values)
                        pending.update(pool.submit(embed, batch) for batch in islice(batches, len(completed)))
                except BaseException:
                    cancelled.set()
                    for future in pending:
                        future.cancel()
                    raise

            def write_vectors(batch, values):
                # Serialize short transactions here. Fetches remain parallel.
                entries = list(zip(batch, values, strict=True))
                with closing(sqlite3.connect(cache.path)) as conn, conn:
                    conn.executemany("INSERT OR REPLACE INTO results VALUES ('embedding', ?, ?)",
                                     [(keys[text], json.dumps(vector)) for text, vector in entries])
                vectors.update(entries)
                if progress:
                    progress.update('正在生成技能向量', increments={'vectorsDone': sum(counts[text] for text in batch)})

            save_batches(missing)
            stale = [text for text in keys if text in reused and len(vectors[text]) != expected_dim]
            if stale:
                reused.difference_update(stale)
                if progress:
                    discarded = -sum(counts[text] for text in stale)
                    progress.update('向量模型维度已改变，正在重算缓存', increments={'vectorsDone': discarded, 'vectorsCached': discarded})
                save_batches(stale)
    hits = sum(counts[text] for text in reused)
    return texts, normalize_vectors([vectors[text] for text in inputs]), hits


def pending_review(index, expected, sources, model_key, stage):
    snapshot, graph = load_snapshot(index)
    if snapshot.name != expected:
        raise ValueError('图谱已有更新，请查看最新建图结果。')
    config = json.loads((snapshot / 'analysis-config.json').read_text(encoding='utf-8'))
    if config['model_key'] != resume_model_key(config['model_key'], model_key):
        raise ValueError('分析模型配置已改变，请恢复原模型配置后重试。')
    pending_profiles = config.pop('pending_profiles', {})
    hashes = {**pending_profiles, **{s.skill_id: s.content_hash for s in graph.skills}}
    paths = {s.skill_id: s.path for s in graph.skills}
    if hashes != {s.skill_id: s.content_hash for s in sources} or any(
            s.path != paths[s.skill_id] for s in sources if s.skill_id in paths):
        raise ValueError('技能源码已改变，请使用「更新图谱」。')
    pairs = [sdk.CandidatePair(a, b, ()) for a, b in config.pop('pending_pairs', [])]
    if not pairs:
        raise ValueError('当前图谱的候选已全部复核。')
    for filename in ['bm25.sqlite', *(['embeddings.npz'] if graph.embedding_model else [])]:
        shutil.copyfile(snapshot / filename, stage / filename)
    return graph, config, pending_profiles, pairs


def same_model_for_append(saved, current):
    if saved == current:
        return True
    prefix = 'http://dsh-host.invalid/'
    if not isinstance(saved, list) or len(saved) != len(current) or saved[1:] != current[1:]:
        return False
    if not all(isinstance(key[0], str) and key[0].startswith(prefix) for key in (saved, current)):
        return False
    try:
        prior, active = [json.loads(unquote(key[0].removeprefix(prefix))) for key in (saved, current)]
    except ValueError:
        return False
    for selection in (prior, active):
        if not isinstance(selection, dict) or selection.get('model') != current[1] or not selection.get('provider'):
            return False
        # Two DSH routes can supply the same selected model and inference options.
        selection.pop('provider')
    return prior == active


def append_baseline(index, previous, sources, config):
    """Reuse a complete published graph when its sources only gained new skills."""
    if not previous or not (index / 'CURRENT').is_file():
        return None
    try:
        snapshot, graph = load_snapshot(index)
        if snapshot.name != previous.strip() or len(graph.skills) >= len(sources):
            return None
        published = json.loads((snapshot / 'analysis-config.json').read_text(encoding='utf-8'))
        if not isinstance(published, dict) or any(published.get(key) for key in ('pending_pairs', 'pending_profiles', 'skipped_sources')):
            return None
        if any(published.get(key) != value for key, value in config.items() if key != 'model_key'):
            return None
        if not same_model_for_append(published.get('model_key'), config['model_key']):
            return None
        if config['embedding_key'] != [graph.embedding_base_url, graph.embedding_model]:
            return None
        current = {skill.skill_id: skill for skill in sources}
        for skill in graph.skills:
            source = current.get(skill.skill_id)
            if source is None or source.model_dump() != skill.model_dump(exclude={'profile'}):
                return None
        validate_snapshot_evidence(graph)
        return graph
    except (OSError, ValueError):
        return None


def analyze(request, client, options):
    source = Path(request['sourcePath']).resolve()
    index = Path(request.get('indexPath') or source / '.skillnet').resolve()
    if index == source or index in source.parents:
        raise ValueError('分析目录不能替换技能库或其上级目录。')
    start = monotonic()
    progress = BuildProgress(start) if request.get('_progress') else None
    if progress:
        progress.update()
    selection = request.get('_host_model')
    retry_snapshot = request.get('retrySnapshot')
    settings = {**request, 'modelSelection': selection}
    locale = output_locale(request)
    _, embedding, config = configuration(settings, client, options, reuse_index=bool(retry_snapshot))
    model_key = config['model_key']
    try:
        previous = pointer(index)
    except UnicodeDecodeError as error:
        raise ValueError('已有图谱指针无法读取。请备份并移开损坏的 CURRENT，再重新建图。') from error
    sources, skipped = read_analysis_sources(source)
    if skipped and (previous or not sources):
        examples = '；'.join(f'{item["id"]}：{item["message"]}' for item in skipped[:3])
        state = '旧图谱已保留' if previous else '没有可用于建图的技能'
        raise ValueError(f'{len(skipped)} 项技能无法读取，{state}。请修正后重新建图。{examples}')
    if not sources:
        raise ValueError('该技能库中没有可用于建图的 SKILL.md。')
    baseline = append_baseline(index, previous, sources, config) if not retry_snapshot else None
    retained = {skill.skill_id: skill.profile for skill in baseline.skills} if baseline else {}
    if baseline:
        config['reused_snapshot'] = previous.strip()
    if progress:
        progress.update(totalSkills=len(sources))
    index.mkdir(parents=True, exist_ok=True)
    cache = open_cache(index / 'cache.sqlite')
    stage = Path(tempfile.mkdtemp(prefix='snapshot-', dir=index))
    timings = {}
    try:
        with ExitStack() as stack:
            send = host_result
            if not selection:
                endpoint = model_endpoint(client.settings, 'analysis')
                connection = stack.enter_context(api_client(endpoint, options.timeout, max_retries=0))
                def paced_state(**state):
                    if progress:
                        wait = state['rateLimitWaitSec']
                        progress.update(**state, note=f'模型限流，等待 {wait} 秒后重试。' if wait else '')

                send = direct_inference(connection, endpoint, AdaptivePacer(options.max_workers, on_state=paced_state), options.timeout)

            calls = Counter()
            count_lock = Lock()

            def infer(payload):
                with count_lock:
                    calls[payload['phase']] += 1
                return send({**payload, 'outputLocale': locale})

            if retry_snapshot:
                graph, config, pending_profiles, pairs = pending_review(index, retry_snapshot, sources, model_key, stage)
                model_key = config['model_key']
                if config.get('output_locale', 'zh-CN') != locale:
                    raise ValueError('Resume this graph in its original language.' if locale == 'en-US' else '请切回原语言继续建图。')
                config.setdefault('output_locale', 'zh-CN')
                skills = graph.skills
                edges = list(graph.relations)
                profile_hits = embedding_hits = 0
                timings.update(profiles=0, retrieval=0)
                if progress:
                    progress.update('正在复核待判候选', profilesDone=len(skills), profilesCached=len(skills),
                                    profilesFailed=len(pending_profiles), candidatePairs=len(pairs))
            else:
                if progress:
                    progress.update('正在提取技能画像', stage='profiles')

                profile_write = Lock()

                def profile(source):
                    key = profile_cache_key(model_key, source, locale)
                    value = retained.get(source.skill_id)
                    if value is None:
                        value = cached_profile(cache.get('profile', key), source)
                    reused = value is not None
                    if not reused:
                        try:
                            value = structured_host_response(
                                PROFILE_PROMPT + '\n' + language_guide(locale),
                                {'skill_id': source.skill_id, 'source': numbered(source.source)}, SkillProfile,
                                SkillProfile.model_json_schema(), ANALYSIS_HOST_TIMEOUT_MS, f'提取画像：{source.skill_id}',
                                lambda profile: sdk.validate_profile(profile, source.source), phase='profile', infer=infer)
                        except RejectedOutput:
                            if progress:
                                progress.update('有技能画像待补', currentSkill=source.name, increments={'profilesFailed': 1})
                            raise
                        with profile_write:
                            cache.put('profile', key, value.model_dump_json())
                        if progress:
                            progress.update('正在提取技能画像', currentSkill=source.name,
                                            increments={'profilesDone': 1, 'profilesGenerated': 1})
                    else:
                        if progress:
                            progress.update('正在复用技能画像缓存', currentSkill=source.name, throttle=True,
                                            increments={'profilesDone': 1, 'profilesCached': 1})
                    return AnalyzedSkill(**source.model_dump(), profile=value), reused

                extracted = []
                pending_profiles = {}
                failures = []
                with ThreadPoolExecutor(max_workers=options.max_workers) as pool:
                    jobs = [(source, pool.submit(profile, source)) for source in sources]
                    for item, job in jobs:
                        try:
                            extracted.append(job.result())
                        except RejectedOutput as error:
                            pending_profiles[item.skill_id] = item.content_hash
                            failures.append(str(error))
                if not extracted or baseline:
                    check_phase_failures(len(extracted), failures)
                skills = [skill for skill, _ in extracted]
                after_profiles = monotonic()
                timings['profiles'] = round(after_profiles - start, 3)
                bm25 = stage / 'bm25.sqlite'
                build_bm25(skills, bm25)
                texts, matrix, embedding_hits = build_vectors(skills, embedding, cache, options, progress)
                pairs = sdk.candidate_pairs(skills, texts, matrix, bm25, options.candidate_limit)
                if baseline:
                    pairs = [pair for pair in pairs if pair.first not in retained or pair.second not in retained]
                if progress:
                    progress.update('已筛选候选关系', candidatePairs=len(pairs))
                np.savez(stage / 'embeddings.npz', ids=np.asarray([s.skill_id for s in skills]), vectors=matrix[:len(skills)])
                after_candidates = monotonic()
                timings['retrieval'] = round(after_candidates - after_profiles, 3)
                profile_hits = sum(hit for _, hit in extracted)
                edges = list(baseline.relations) if baseline else []
                graph = GraphSnapshot(skills=skills, relations=[], embedding_model=embedding.model,
                                      embedding_base_url=embedding.base_url)
            relation_start = monotonic()
            timings['screen'] = 0
            pending = []
            judged = prefill_relations(cache, skills, pairs, model_key, options, allow_unresolved=True,
                                       pending_pairs=pending, infer=infer, retry_only=bool(retry_snapshot), progress=progress,
                                       locale=locale)
            timings['relations'] = round(monotonic() - relation_start, 3)
        pending_set = set(map(tuple, pending))
        by_id = {s.skill_id: s for s in skills}
        for pair in pairs:
            if (pair.first, pair.second) in pending_set:
                continue
            first, second = by_id[pair.first], by_id[pair.second]
            judgment = cached_judgment(cache.get('relation', relation_cache_key(model_key, first, second, locale)), first, second)
            if judgment is None:
                raise ValueError('关系缓存已改变，请重新建图。已有图谱与已校验缓存保留。')
            edges.extend(sdk.normalize_relations(judgment, first, second))
        if progress:
            progress.update('正在发布图谱快照', stage='publishing')
        if retry_snapshot and len(pending) == len(pairs):
            published_snapshot = retry_snapshot
            shutil.rmtree(stage)
        else:
            graph.relations = edges
            save(stage / 'graph.json', graph.model_dump(mode='json'))
            materialize_wiki(stage / 'wiki', skills, edges)
            save(stage / 'analysis-config.json', {**config, **({'pending_pairs': pending} if pending else {}),
                                                  **({'pending_profiles': pending_profiles} if pending_profiles else {}),
                                                  **({'skipped_sources': skipped} if skipped else {})})
            published_snapshot = stage.name
        fresh, fresh_skipped = read_analysis_sources(source)
        if fresh_skipped != skipped or [(s.skill_id, s.content_hash, s.path) for s in fresh] != [
                (s.skill_id, s.content_hash, s.path) for s in sources]:
            raise ValueError('技能库源码已改变，未发布图谱。请重新点击建图。')
        if pointer(index) != previous:
            raise ValueError('已有更新的图谱发布，请重新建图。已校验缓存保留。')
        if published_snapshot == stage.name:
            sdk.publish(index, stage)
    except sqlite3.DatabaseError as error:
        shutil.rmtree(stage, ignore_errors=True)
        if is_corrupt(error):
            raise ValueError('建图数据库已损坏。请保留现有图谱，备份并检查缓存文件后重试。') from error
        raise
    except BaseException:
        shutil.rmtree(stage, ignore_errors=True)
        raise
    timings['total'] = round(monotonic() - start, 3)
    counts = Counter(edge.type for edge in edges)
    return {'index_dir': str(index), 'snapshot': published_snapshot, 'skill_count': len(skills),
            **({'skipped_sources': skipped} if skipped else {}),
            **({'reused_snapshot': config['reused_snapshot']} if 'reused_snapshot' in config else {}),
            **({'retried_candidates': len(pairs)} if retry_snapshot else {}),
            'relation_counts': {kind: counts[kind] for kind in ('compose_with', 'similar_to')},
            'cache_hits': {'profiles': profile_hits, 'embeddings': embedding_hits,
                           'relations': len(pairs) - judged - len(pending)},
            'pending_profiles': list(pending_profiles), 'candidate_pairs': len(pairs), 'screened_out': 0, 'pending_relations': len(pending), 'seconds': timings,
            'model_calls': dict(calls), 'retrieval_mode': config['mode']}
