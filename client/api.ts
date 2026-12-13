// The initiating window may change language while another task is running.
let outputLocale = 'zh-CN'
export function setOutputLocale(active?: string) {
  outputLocale = /^en(?:[-_]|$)/i.test(active ?? '') ? 'en-US' : 'zh-CN'
  return outputLocale
}

export class ApiError extends Error {
  constructor(message: string, public readonly code?: string) {
    super(message)
    this.name = 'ApiError'
  }
}

export async function api(action: string, args: object = {}, signal?: AbortSignal): Promise<any> {
  const options = action === 'status' ? { signal } : {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-skillnet-locale': outputLocale }, body: JSON.stringify(args), signal,
  }
  const send = () => fetch(`api/skillnet/${action}`, options)
  let response = await send()
  // The desktop host may mount the UI before its read endpoints are registered.
  // Never replay mutations or model calls.
  if (['features', 'status', 'libraries', 'workspace-config'].includes(action)) {
    for (const delay of [120, 300, 700, 1400]) {
      if (response.status !== 404) break
      await new Promise(resolve => setTimeout(resolve, delay))
      signal?.throwIfAborted()
      response = await send()
    }
  }
  if (!response.headers.get('content-type')?.includes('application/json')) throw new Error(response.status === 404 ? '插件后端仍是旧版。请在当前任务结束后重启 DSH，再打开 SkillNet。' : '无法连接 SkillNet 后端。')
  const value = await response.json()
  if (!response.ok || !value.ok) throw new ApiError(value.error?.message || 'SkillNet 请求失败。', value.error?.code)
  return value.data
}
