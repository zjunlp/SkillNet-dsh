"""Batch, validate and resume relation judgments for a graph build."""

import json
import re
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from threading import Lock
from types import SimpleNamespace

from analysis_state import output_locale, relation_cache_key
from host_protocol import ANALYSIS_HOST_TIMEOUT_MS, host_result
from analysis_cache import cached_judgment
from openai import APIStatusError

from model_response import (RejectedOutput, parse_host_response, repair_record, request_json,
                            structured_host_response, validate_record)


RELATION_BATCH_SIZE = 4
FINAL_REVIEW_LIMIT = 3
CONTEXT_LIMIT = re.compile(r'context[_ -]length[_ -]exceeded|maximum context length|context window exceeded|prompt (?:is )?too long|input (?:is )?too long', re.I)


def check_phase_failures(passed, failures):
    if failures:
        remaining = f'\n另有 {len(failures) - 5} 项未通过。' if len(failures) > 5 else ''
        raise ValueError(f'本阶段 {len(failures)} 项模型结果未通过校验，{passed} 项已通过。'
                         '用同一模型再次建图可复用已通过的结果。\n'
                         + '\n'.join(failures[:5]) + remaining)


def relation_batches(pairs, block_sizes, batch_size=RELATION_BATCH_SIZE):
    neighbors = defaultdict(dict)
    for pair in pairs:
        neighbors[pair.first][pair.second] = pair
        neighbors[pair.second][pair.first] = pair
    while neighbors:
        anchor = min(neighbors, key=lambda name: (-len(neighbors[name]), -block_sizes[name], name))
        candidates = sorted(neighbors[anchor])[:batch_size]
        batch = []
        size = block_sizes[anchor]
        for other in candidates:
            if batch and size + block_sizes[other] > 96_000:
                break
            size += block_sizes[other]
            batch.append((other, neighbors[anchor].pop(other)))
            del neighbors[other][anchor]
            if not neighbors[other]:
                del neighbors[other]
        if not neighbors[anchor]:
            del neighbors[anchor]
        yield anchor, batch


def unique_json_fields(entries):
    fields = {}
    for name, value in entries:
        # A repeated decision is ambiguous. Mark it invalid without discarding
        # its siblings or letting the last occurrence silently replace it.
        fields[name] = None if name in fields else value
    return fields


def envelope_decision(value):
    # Accept both raw decisions and envelopes from earlier clients.
    return value['decision'] if isinstance(value, dict) and 'decision' in value and 'outcome' not in value else value


def parse_batch_decisions(content, candidates, *, truncated=False):
    expected = set(candidates)
    decoder = json.JSONDecoder(object_pairs_hook=unique_json_fields)
    decisions = {}
    for line in content.splitlines():
        line = line.strip()
        try:
            row = decoder.decode(line)
        except json.JSONDecodeError:
            if truncated or not line.startswith('{'):
                continue
            try:
                row = decoder.decode(repair_record(line))
            except json.JSONDecodeError:
                continue
        if isinstance(row, dict) and {'candidate', 'decision'} <= row.keys():
            candidate = row['candidate']
            if isinstance(candidate, str) and candidate in expected:
                decisions[candidate] = None if candidate in decisions else row['decision']
    if decisions:
        return decisions

    # The previous format can still be returned by a model. Its complete
    # entries can be decoded even when the outer object is missing its end.
    text = re.sub(r'^\s*\x60{3}(?:json)?[ \t]*\r?\n', '', content, count=1, flags=re.I)
    envelope = re.match(r'\s*\{\s*"decisions"\s*:\s*\{', text)
    if envelope is None:
        return {}
    try:
        rows = decoder.decode(text).get('decisions')
    except ValueError:
        pass
    else:
        return {name: envelope_decision(value) for name, value in rows.items() if name in expected} if isinstance(rows, dict) else {}
    for name in expected:
        key = re.escape(json.dumps(name, ensure_ascii=False))
        matches = list(re.finditer(r'(?<!\\)' + key + r'\s*:\s*', text[envelope.end():]))
        if len(matches) != 1:
            continue
        try:
            value, _ = decoder.raw_decode(text, envelope.end() + matches[0].end())
            decisions[name] = envelope_decision(value)
        except ValueError:
            continue
    return decisions


def batch_decisions(system, anchor, batch, blocks, timeout_ms, infer):
    from skillnet_ai.core.models import RelationJudgment

    original = RelationJudgment.model_json_schema()
    candidates = [other for other, _ in batch]
    schema = {'type': 'object', 'required': ['candidate', 'decision'], 'additionalProperties': False,
              '$defs': {**original['$defs'], 'PairDecision': original['properties']['decision']},
              'properties': {'candidate': {'type': 'string', 'enum': candidates},
                             'decision': {'$ref': '#/$defs/PairDecision'}}}
    payload = {'anchor': blocks[anchor],
               'candidates': [{**blocks[other], 'retrieval_hints': pair.hints} for other, pair in batch]}
    try:
        response = infer({
            'method': 'chat', 'expect_json': True, 'format': 'relation-lines', 'phase': 'relation',
            'system': system + '\nJSON schema for each line:\n' + json.dumps(schema, ensure_ascii=False),
            'prompt': json.dumps(payload, ensure_ascii=False), 'max_turns': 1,
            'timeout_ms': timeout_ms, 'label': f'批量判断关系：{anchor}（{len(batch)} 个候选）',
        })
    except (APIStatusError, RuntimeError) as error:
        if isinstance(error, APIStatusError) and error.status_code not in (400, 413, 422):
            raise
        if not (CONTEXT_LIMIT.search(str(error)) or getattr(error, 'code', None) == 'context_length_exceeded'):
            raise
        return {}
    content = response.get('content') if isinstance(response, dict) else None
    return parse_batch_decisions(content, candidates, truncated=response.get('truncated', False)) if isinstance(content, str) else {}


def prefill_relations(cache, skills, pairs, model_key, options, *, allow_unresolved=False, pending_pairs=None, infer=host_result,
                      batch_size=RELATION_BATCH_SIZE, retry_only=False, progress=None, locale='zh-CN'):
    from skillnet_ai import analyzer as sdk
    from skillnet_ai.core.models import RelationJudgment
    from skillnet_ai.router.wiki import numbered
    from prompts import RELATION_BATCH_JSONL_SYSTEM, RELATION_SINGLE_SYSTEM, relation_system

    by_id = {skill.skill_id: skill for skill in skills}
    keys = {}
    for pair in pairs:
        first, second = by_id[pair.first], by_id[pair.second]
        key = relation_cache_key(model_key, first, second, locale)
        if cached_judgment(cache.get('relation', key), first, second) is None:
            keys[pair] = key
    if progress:
        hits = len(pairs) - len(keys)
        progress.update('正在复核候选关系', stage='relations', relationsTotal=len(pairs), relationsDone=hits,
                        relationsCached=hits, relationsJudged=0, relationsPending=len(keys))
    if not keys:
        return 0

    blocks = {skill.skill_id: {'skill_id': skill.skill_id, 'profile': skill.profile.model_dump(),
                               'source': numbered(skill.source)} for skill in skills}
    sizes = {name: len(json.dumps(block, ensure_ascii=False).encode('utf-8')) for name, block in blocks.items()}
    single_system = relation_system(RELATION_SINGLE_SYSTEM, locale)
    batch_system = relation_system(RELATION_BATCH_JSONL_SYSTEM, locale)
    timeout_ms = max(ANALYSIS_HOST_TIMEOUT_MS, int(options.timeout * 1000))
    cache_write = Lock()

    def save_judgment(pair, judgment, edges):
        if judgment.decision.outcome == 'related':
            judgment.decision.relations = edges
        # Each SDK put opens a SQLite transaction. Keep inference parallel but
        # let only one worker from this review hold the cache writer slot.
        with cache_write:
            cache.put('relation', keys[pair], judgment.model_dump_json())
        if progress:
            progress.update('正在复核候选关系', increments={'relationsDone': 1, 'relationsJudged': 1, 'relationsPending': -1})

    def judge_single(pair):
        first, second = by_id[pair.first], by_id[pair.second]
        judgment = structured_host_response(
            single_system, {'skills': [blocks[pair.first], blocks[pair.second]], 'retrieval_hints': pair.hints},
            RelationJudgment, sdk.relation_schema(first, second), timeout_ms, f'判断关系：{pair.first}、{pair.second}',
            lambda value: sdk.normalize_relations(value, first, second), phase='relation', infer=infer,
        )
        save_judgment(pair, judgment, sdk.normalize_relations(judgment, first, second))

    def final_review(pair):
        # One fresh, independent answer per remaining pair; no correction loop.
        from openai import APIError
        first, second = by_id[pair.first], by_id[pair.second]
        label = f'复核剩余 {len(remaining)} 对候选：{pair.first}、{pair.second}'
        try:
            response = request_json(single_system, {'skills': [blocks[pair.first], blocks[pair.second]],
                                    'retrieval_hints': pair.hints}, sdk.relation_schema(first, second),
                                    timeout_ms, label, phase='relation', infer=infer)
            if response.get('truncated'):
                raise ValueError('模型输出达到长度上限。')
            judgment = parse_host_response(RelationJudgment, response['content'])
            edges = sdk.normalize_relations(judgment, first, second)
        except (ValueError, RuntimeError, APIError) as error:
            return pair, f'{label}：{error}'
        save_judgment(pair, judgment, edges)
        return None

    def judge_batch(group):
        anchor, batch = group
        decisions = batch_decisions(batch_system, anchor, batch, blocks, timeout_ms, infer) if len(batch) > 1 else {}
        pending = []
        for other, pair in batch:
            if other in decisions:
                try:
                    result = validate_record(RelationJudgment, {'decision': decisions[other]})
                    edges = sdk.normalize_relations(result, by_id[pair.first], by_id[pair.second])
                except ValueError:
                    pass
                else:
                    save_judgment(pair, result, edges)
                    continue
            pending.append(pair)
        # Persist valid siblings before retrying any rejected decision.
        failures = []
        for pair in pending:
            try:
                judge_single(pair)
            except RejectedOutput as error:
                failures.append((pair, str(error)))
        return failures

    with ThreadPoolExecutor(max_workers=options.max_workers) as pool:
        if retry_only:
            remaining = list(keys)
        else:
            failures = [error for group in pool.map(judge_batch, relation_batches(keys, sizes, batch_size)) for error in group]
            remaining = [pair for pair, _ in failures] if pending_pairs is not None and len(failures) <= FINAL_REVIEW_LIMIT else []
        if remaining:
            if progress:
                progress.update(f'正在复核剩余 {len(remaining)} 对候选')
            failures = [error for error in pool.map(final_review, remaining) if error]
    if pending_pairs is not None:
        pending_pairs.extend([pair.first, pair.second] for pair, _ in failures)
    widespread = len(failures) > FINAL_REVIEW_LIMIT and len(failures) / len(pairs) >= 0.05
    if failures and (not allow_unresolved or pending_pairs is not None and not retry_only and (len(failures) == len(pairs) or widespread)):
        check_phase_failures(len(pairs) - len(failures), [message for _, message in failures])
    return len(keys) - len(failures)


def review_sample(request):
    from pathlib import Path
    from skillnet_ai import AnalysisOptions
    from skillnet_ai.analyzer import CandidatePair
    from skillnet_ai.core.library import load_snapshot

    snapshot, graph = load_snapshot(Path(request['indexPath']), max_bytes=32 * 1024 * 1024)
    sample = request['sample']
    if snapshot.name != sample['snapshot']:
        raise ValueError('固定小样本对应的图谱已更新，请重新准备样本。')
    skills = {skill.skill_id: skill for skill in graph.skills}
    pairs = [CandidatePair(*row['skills'], tuple(row['hints'])) for row in sample['pairs']]
    ids = {(pair.first, pair.second) for pair in pairs}
    if len(ids) != len(pairs) or not 2 <= len(pairs) <= 32 or any(
        first >= second or first not in skills or second not in skills for first, second in ids
    ):
        raise ValueError('固定小样本包含无效或重复的关系对。')
    locale = output_locale(request)
    keys = {pair: json.dumps(relation_cache_key([], skills[pair.first], skills[pair.second], locale), sort_keys=True)
            for pair in pairs}
    # Both passes start empty. The published graph supplies the inputs and
    # reference decisions; neither pass writes to the library cache.
    results = {}
    cache = SimpleNamespace(
        get=lambda _namespace, key: results.get(json.dumps(key, sort_keys=True)),
        put=lambda _namespace, key, value: results.__setitem__(json.dumps(key, sort_keys=True), value),
    )
    sampled_skills = [skills[name] for name in sorted({name for pair in ids for name in pair})]
    completed = prefill_relations(cache, sampled_skills, pairs, [], AnalysisOptions(max_workers=2), allow_unresolved=True, locale=locale)
    reference = defaultdict(list)
    for edge in graph.relations:
        key = tuple(sorted((edge.source, edge.target)))
        if key in ids:
            reference[key].append(edge.model_dump())
    judgments = []
    for pair in pairs:
        key = (pair.first, pair.second)
        value = results.get(keys[pair])
        judgments.append({'skills': key, 'decision': json.loads(value)['decision'] if value else None,
                          'reference_relations': reference[key]})
    return {'completed': completed, 'pairs': judgments}
