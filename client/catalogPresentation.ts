export const categories = ['Development', 'AIGC', 'Productivity', 'Business', 'Research', 'Lifestyle', 'Data']

type CatalogPage = {
  mode: string, page: number, limit: number, skills: unknown[], candidates?: unknown[], total?: number, hasMore?: boolean
}

export function catalogPagination(result: CatalogPage) {
  const { mode, candidates, page, limit } = result
  if (mode !== 'keyword' && !candidates) return
  const total = candidates?.length ?? result.total
  const pages = total == null ? undefined : Math.ceil(total / limit)
  const hasNext = pages == null ? (result.hasMore ?? result.skills.length >= limit) : page < pages
  if (page === 1 && !hasNext) return

  const current = page.toLocaleString('en-US')
  return {
    label: pages != null && page <= pages ? `第 ${current} / ${pages.toLocaleString('en-US')} 页` : `第 ${current} 页`,
    // Refreshing a catalog that shrank can leave the requested page past the end.
    previous: page > 1 ? Math.min(page - 1, Math.max(1, pages ?? page)) : null,
    hasNext,
  }
}

export function starLabel(value: number) {
  if (!Number.isFinite(value) || value < 1000) return String(value ?? 0)
  return `${Math.round(value / (value < 10_000 ? 100 : 1000)) / (value < 10_000 ? 10 : 1)}k`
}

export function foldRepositories<T extends { skill_url: string, repo_name?: string }>(skills: T[], expanded: Set<string>) {
  const counts = new Map<string, number>()
  const hidden = new Map<string, number>()
  const visible = skills.filter(skill => {
    const repo = repositoryKey(skill)
    const count = (counts.get(repo) || 0) + 1
    counts.set(repo, count)
    if (count <= 2) return true
    hidden.set(repo, (hidden.get(repo) || 0) + 1)
    return expanded.has(repo)
  })
  return { visible, hidden }
}

function repositoryKey(skill: { skill_url: string, repo_name?: string }) {
  const url = URL.parse(skill.skill_url)
  if (url?.hostname === 'github.com') return url.pathname.split('/').slice(1, 3).join('/').toLowerCase()
  return skill.repo_name?.toLowerCase() || skill.skill_url
}
