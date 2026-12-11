"""Read the current skill packages without losing good files to one bad entry."""

import hashlib
import json
from pathlib import Path

from skillnet_ai.core.library import load_snapshot, read_source, validate_snapshot_evidence
from skillnet_ai.web.library import MAX_BYTES, MAX_RELATIONS, MAX_SKILLS, read_library


MAX_WORKSPACE_SNAPSHOT_BYTES = 32 * 1024 * 1024


def read_analysis_sources(root):
    if not root.is_dir():
        raise ValueError("技能库目录不存在或不可读取。")
    paths = sorted(path for path in root.glob("*/SKILL.md") if not path.parent.name.startswith("."))
    if len(paths) > MAX_SKILLS:
        raise ValueError("单个技能库最多支持 5,000 项技能。")
    sources, skipped = [], []
    remaining = MAX_BYTES
    for path in paths:
        try:
            size = path.stat().st_size
        except OSError as error:
            skipped.append({"id": path.parent.name, "message": str(error)})
            continue
        if size > remaining:
            raise ValueError("技能源码总大小超过 20 MiB，请选择较小的技能库。")
        remaining -= size
        try:
            sources.append(read_source(path, max_bytes=size))
        except (OSError, ValueError) as error:
            skipped.append({"id": path.parent.name, "message": str(error)})
    return sources, skipped


def snapshot_revision(pointer):
    try:
        with pointer.open(encoding="utf-8") as stream:
            revision = stream.read(256).strip()
    except (OSError, UnicodeError):
        return None
    if Path(revision).name == revision and revision.startswith("snapshot-"):
        return revision
    return None


def read_workspace_library(source_path, index_path):
    index = Path(index_path or Path(source_path) / ".skillnet").resolve()
    pointer = index / "CURRENT"
    revision = snapshot_revision(pointer)
    data = read_library(source_path, index_path)
    next_revision = snapshot_revision(pointer)
    if revision != next_revision:
        revision = next_revision
        data = read_library(source_path, index_path)
        if revision != snapshot_revision(pointer):
            data.update(graph=None, analysisStatus="error", analysisError="图谱正在更新，请稍后重新读取。")
            return data
    if not revision:
        return data

    directory = index / revision
    # SDK 0.1.5 caps the whole snapshot at the same size as source text alone.
    # The desktop also reads profiles and relations, under its own bounded limit.
    if data["graph"] is None and data["analysisError"]:
        try:
            size = (directory / "graph.json").stat().st_size
            if size > MAX_BYTES:
                if size > MAX_WORKSPACE_SNAPSHOT_BYTES:
                    raise ValueError("图谱快照超过桌面读取上限（32 MiB）。技能源码仍可查看。")
                loaded, graph = load_snapshot(index, max_bytes=MAX_WORKSPACE_SNAPSHOT_BYTES)
                if loaded != directory:
                    return data
                if len(graph.skills) > MAX_SKILLS or len(graph.relations) > MAX_RELATIONS:
                    raise ValueError("Analysis exceeds 5,000 skills or 20,000 relationships.")
                validate_snapshot_evidence(graph)
                current = {skill["id"]: skill["source"] for skill in data["source"]["skills"]}
                analyzed = {skill.skill_id: skill.source for skill in graph.skills}
                if current and not current.keys() & analyzed.keys():
                    raise ValueError("The analysis folder and skill library have no skills in common.")
                data.update(graph=graph.model_dump(), analysisStatus="ready", analysisError=None,
                            changedSkills=sum(current[key] != analyzed[key] for key in current.keys() & analyzed.keys()),
                            removedSkills=len(analyzed.keys() - current.keys()),
                            addedSkills=len(current.keys() - analyzed.keys()))
        except (OSError, ValueError) as error:
            data.update(analysisStatus="error", analysisError=str(error))

    if not data["graph"]:
        return data
    data["snapshotRevision"] = revision
    if not data["addedSkills"]:
        return data
    try:
        meta = directory / "analysis-config.json"
        if not meta.is_file() or snapshot_revision(pointer) != revision:
            return data
        metadata = json.loads(meta.read_text(encoding="utf-8"))
        pending = metadata.get("pending_profiles", {}) if isinstance(metadata, dict) else None
        if not isinstance(pending, dict):
            raise ValueError("invalid analysis metadata")
    except (OSError, ValueError):
        data["warnings"].append("无法读取当前图谱的待分析记录，已按当前文件显示变更。")
        return data
    graphed = {skill["skill_id"] for skill in data["graph"]["skills"]}
    known = [skill["id"] for skill in data["source"]["skills"] if skill["id"] not in graphed
             and pending.get(skill["id"]) == hashlib.sha256(skill["source"].encode()).hexdigest()]
    data["pendingProfiles"] = known
    data["addedSkills"] -= len(known)
    return data
