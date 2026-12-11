import { setTimeout } from 'node:timers/promises';

const serialIntervalMs = 1_500;
const backoffMs = [5_000, 15_000, 30_000, 60_000];
const transientCodes = new Set(['ECONNRESET', 'ECONNREFUSED', 'ETIMEDOUT', 'EPIPE', 'EAI_AGAIN',
  'UND_ERR_CONNECT_TIMEOUT', 'UND_ERR_HEADERS_TIMEOUT', 'UND_ERR_SOCKET']);

function isRateLimit(error) {
  const status = Number(error?.status ?? error?.statusCode);
  if (status) return [429, 503].includes(status);
  return /\b(?:request burst|too many requests|rate[ _-]?limit|(?:http|status(?: code)?)\s*[:=]?\s*(?:429|503)|(?:429|503)\s+(?:server error|service unavailable|too many requests))\b/i.test(error?.message || '');
}

function isTransient(error) {
  return [408, 500, 502, 504].includes(Number(error?.status ?? error?.statusCode)) ||
    error?.name === 'TimeoutError' || transientCodes.has(error?.code) || transientCodes.has(error?.cause?.code);
}

function retryAfterMs(error) {
  const header = error.headers?.get?.('retry-after') ?? error.headers?.['retry-after'];
  if (header === undefined || header === null || header === '') return;
  const value = Number(header);
  if (Number.isFinite(value) && value >= 0) return value * 1_000;
  const until = Date.parse(header);
  if (Number.isFinite(until)) return Math.max(0, until - Date.now());
}

async function waitForSlot(active, signal) {
  if (!signal) return Promise.race(active);
  const { promise, reject } = Promise.withResolvers();
  const aborted = () => reject(signal.reason);
  signal.addEventListener('abort', aborted, { once: true });
  try { await Promise.race([...active, promise]); }
  finally { signal.removeEventListener('abort', aborted); }
}

export function createAnalysisPacer(invoke, progress = () => {}, {
  maxCapacity = 8, initialCapacity = 2, minStartIntervalMs = 200, onState,
  maxAttempts = 6, budgetMs = 120_000, retryAfterLimitMs = 120_000, random = Math.random,
  now = () => performance.now(), wait = (ms, signal) => setTimeout(ms, undefined, { signal }),
} = {}) {
  const active = new Set();
  let warmedUp = false, capacity = Math.min(maxCapacity, initialCapacity), softCeiling = maxCapacity;
  let lastStart = -Infinity, cooldownUntil = 0, cooldownIndex = 0;
  let successes = 0, serialFailures = 0, generation = 0, stopped;
  const concurrency = () => warmedUp ? capacity : 1;
  const publish = () => onState?.({ concurrency: concurrency(), maxConcurrency: maxCapacity, softCeiling,
    rateLimitWaitSec: Math.max(0, Math.ceil((cooldownUntil - now()) / 1_000)) });
  publish();

  async function acquire(signal, deadline = Infinity, previousError) {
    for (;;) {
      signal?.throwIfAborted();
      if (stopped) throw stopped;
      const budget = deadline - now();
      if (budget <= 0) throw previousError;
      const current = concurrency();
      if (active.size >= current) {
        const expires = Number.isFinite(budget) ? AbortSignal.timeout(Math.ceil(budget)) : null;
        const slotSignal = expires && signal ? AbortSignal.any([expires, signal]) : expires || signal;
        try { await waitForSlot(active, slotSignal); }
        catch (error) { throw expires?.aborted && !signal?.aborted ? previousError : error; }
        continue;
      }
      const remaining = Math.max(cooldownUntil, lastStart + (current === 1 ? serialIntervalMs : minStartIntervalMs)) - now();
      if (remaining > 0) {
        if (remaining >= budget) throw previousError;
        await wait(remaining, signal);
        continue;
      }
      const { promise, resolve } = Promise.withResolvers();
      active.add(promise);
      lastStart = now();
      if (cooldownUntil) { cooldownUntil = 0; publish(); }
      return { generation, capacity: current, release() { active.delete(promise); resolve(); } };
    }
  }

  return async (payload, signal) => {
    let deadline, previousError;
    for (let attempt = 1; ; attempt++) {
      const slot = await acquire(signal, deadline, previousError);
      deadline ??= now() + Math.max(budgetMs, Number(payload?.timeout_ms) || 0);
      const expires = AbortSignal.timeout(Math.max(1, Math.ceil(deadline - now())));
      const attemptSignal = signal ? AbortSignal.any([signal, expires]) : expires;
      let transientDelay;
      try {
        attemptSignal.throwIfAborted();
        const result = await invoke(payload, attemptSignal);
        attemptSignal.throwIfAborted();
        if (slot.generation !== generation) return result;
        serialFailures = cooldownIndex = 0;
        if (!warmedUp) { warmedUp = true; publish(); }
        if (++successes >= (capacity < softCeiling ? 4 : 16) && capacity < maxCapacity) {
          capacity++;
          successes = 0;
          publish();
          progress(`请求稳定，调整为 ${capacity} 并发`);
        }
        return result;
      } catch (error) {
        if (attemptSignal.aborted) throw error;
        const limited = isRateLimit(error);
        if (!limited && !isTransient(error)) throw error;
        if (stopped) throw stopped;
        previousError = error;
        const suggested = retryAfterMs(error);
        if (limited && (suggested > retryAfterLimitMs || suggested >= deadline - now())) {
          stopped = new Error('模型服务要求等待时间超过本次重试预算。已保留建图缓存，请稍后重试。', { cause: error });
          stopped.code = 'ANALYSIS_RATE_LIMIT';
          cooldownUntil = 0;
          publish();
          throw stopped;
        }
        if (!limited) {
          transientDelay = suggested ?? Math.round(Math.min(8_000, 500 * 2 ** (attempt - 1)) * (1 + random()));
        } else if (slot.generation !== generation) {
          if (suggested !== undefined && now() + suggested > cooldownUntil) { cooldownUntil = now() + suggested; publish(); }
        } else {
          const previous = concurrency();
          warmedUp = true;
          capacity = Math.max(1, Math.floor(previous / 2));
          softCeiling = Math.min(softCeiling, Math.max(1, previous - 1));
          successes = 0;
          generation++;
          if (slot.capacity === 1 && ++serialFailures >= 4) {
            stopped = new Error(`模型持续限流，已保留完成的建图缓存。稍后可重新点击建图。\n${error.message}`, { cause: error });
            stopped.code = 'ANALYSIS_RATE_LIMIT';
            cooldownUntil = 0;
            publish();
            throw stopped;
          }
          const delay = suggested ?? backoffMs[Math.min(cooldownIndex, backoffMs.length - 1)];
          cooldownIndex++;
          cooldownUntil = Math.max(cooldownUntil, now() + delay);
          publish();
          progress(`模型请求过密，等待 ${Math.ceil(delay / 1_000)} 秒后${capacity === 1 ? '单并发' : capacity + ' 并发'}重试`);
        }
        if (attempt >= maxAttempts || transientDelay > retryAfterLimitMs || transientDelay >= deadline - now()) throw error;
      } finally { slot.release(); }
      if (transientDelay > 0) await wait(transientDelay, signal);
    }
  };
}
