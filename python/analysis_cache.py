"""Read validated derived results without changing the SDK's on-disk cache format."""

import json
import math
import sqlite3
from contextlib import closing

import numpy as np

from skillnet_ai import analyzer as sdk
from skillnet_ai.core.models import RelationJudgment, SkillProfile


def is_corrupt(error):
    return (getattr(error, 'sqlite_errorcode', 0) & 0xff) in (sqlite3.SQLITE_CORRUPT, sqlite3.SQLITE_NOTADB)


def recovered_cache_path(path):
    # SQLite connections in another process may still reference the old file.
    return path.with_name(f'{path.stem}-recovered{path.suffix}')


def open_cache(path):
    try:
        return sdk.ModelCache(path)
    except sqlite3.DatabaseError as error:
        if not is_corrupt(error):
            raise
    try:
        return sdk.ModelCache(recovered_cache_path(path))
    except sqlite3.DatabaseError as error:
        if not is_corrupt(error):
            raise
        raise ValueError('原缓存和恢复缓存均已损坏。请关闭建图作业后备份并移开损坏的缓存文件，现有图谱仍可保留。') from error


def inspect_cache(path, read):
    """Inspect cached values without creating files or mistaking busy locks for corruption."""
    for candidate in (path, recovered_cache_path(path)):
        if not candidate.is_file():
            return read(lambda _namespace, _key: None)
        try:
            with closing(sqlite3.connect(candidate.as_uri() + '?mode=ro', uri=True)) as connection:
                exists = connection.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='results'").fetchone()
                if not exists:
                    return read(lambda _namespace, _key: None)

                def get(namespace, key):
                    row = connection.execute('SELECT value FROM results WHERE namespace=? AND key=?',
                                             (namespace, json.dumps(key, sort_keys=True))).fetchone()
                    return row[0] if row else None

                return read(get)
        except sqlite3.DatabaseError as error:
            if not is_corrupt(error):
                raise
    return read(lambda _namespace, _key: None)


def cached_profile(raw, source):
    if raw is not None:
        try:
            value = SkillProfile.model_validate_json(raw)
            sdk.validate_profile(value, source.source)
            return value
        except (TypeError, ValueError):
            pass


def cached_judgment(raw, first, second):
    if raw is not None:
        try:
            value = RelationJudgment.model_validate_json(raw)
            sdk.normalize_relations(value, first, second)
            return value
        except (TypeError, ValueError):
            pass


def valid_vector(value):
    if not isinstance(value, list) or not value:
        return False
    try:
        return (all(type(item) in (int, float) and math.isfinite(item) for item in value)
                and any(value))
    except OverflowError:
        return False


def normalize_vectors(values):
    # Very large finite inputs can still overflow the SDK's float32 norm.
    with np.errstate(over='raise', invalid='raise'):
        try:
            return sdk.normalize(values)
        except FloatingPointError as error:
            raise ValueError('向量超出可用数值范围。') from error


def cached_vector(raw):
    if raw is not None:
        try:
            value = json.loads(raw)
            if valid_vector(value):
                normalize_vectors([value])
                return value
        except (TypeError, ValueError, OverflowError):
            pass
