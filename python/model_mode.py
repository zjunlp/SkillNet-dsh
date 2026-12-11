"""Embedding-free task routing for SkillNet 0.1.5."""

import json
import tempfile
from pathlib import Path


def route(request, *, endpoint, options, backend):
    """Explore current source packages, including libraries with no graph yet."""
    from skillnet_ai.core.validation import parse_frontmatter
    from skillnet_ai.router.router import explore
    from skillnet_ai.router.wiki import numbered, page_name, source_page
    from library_sources import read_analysis_sources

    query = request['query']
    k = request.get('k', 5)
    if not isinstance(query, str) or not query.strip():
        raise ValueError('请输入路由任务。')
    if isinstance(k, bool) or not isinstance(k, int) or not 1 <= k <= 20:
        raise ValueError('路由数量应为 1 至 20。')
    root_path = Path(request['sourcePath'])
    if not root_path.is_absolute():
        raise ValueError('请输入目录的绝对路径。')
    sources, skipped = read_analysis_sources(root_path.resolve())
    if not sources:
        names = '、'.join(item['id'] for item in skipped[:5])
        raise ValueError('技能库没有可用于路由的技能。' + (f'请检查：{names}。' if names else ''))
    with tempfile.TemporaryDirectory(prefix='skillnet-model-route-') as temporary:
        root = Path(temporary)
        (root / 'cards').mkdir()
        (root / 'sources').mkdir()
        catalog = []
        for skill in sources:
            metadata = parse_frontmatter(skill.source)
            card = f'cards/{page_name(skill.skill_id)}.md'
            entry = {'skill_id': skill.skill_id, 'name': skill.name,
                     'description': metadata.get('description', ''),
                     'card': card, 'source': source_page(skill.skill_id)}
            catalog.append(entry)
            # Metadata is source data, not an invented analyzed profile.
            (root / card).write_text(json.dumps(entry, ensure_ascii=False, indent=2), encoding='utf-8')
            (root / source_page(skill.skill_id)).write_text(numbered(skill.source), encoding='utf-8')
        header = '# Task Wiki\n\nCurrent skill sources; no analyzed relationships are supplied.\n'
        if len(catalog) <= 64:
            index = header + '\n' + json.dumps(catalog, ensure_ascii=False, indent=2)
        else:
            pages = []
            for offset in range(0, len(catalog), 64):
                name = f'catalog-{offset // 64 + 1}.json'
                chunk = catalog[offset:offset + 64]
                (root / name).write_text(json.dumps(chunk, ensure_ascii=False, indent=2), encoding='utf-8')
                pages.append({'page': name, 'skills': [s['skill_id'] for s in chunk]})
            index = header + '\nCatalog pages:\n' + json.dumps(pages, ensure_ascii=False, indent=2)
        (root / 'index.md').write_text(index, encoding='utf-8')
        (root / 'relations.json').write_text('[]', encoding='utf-8')
        result = explore(root, query, sources, k, endpoint, options, backend).model_dump(mode='json')
    # Bind handoff to exactly the current source set, even without an index.
    result['source_versions'] = {s.skill_id: s.content_hash for s in sources}
    if skipped:
        result['skipped_sources'] = skipped
    return result
