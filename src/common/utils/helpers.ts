export const sleep = (ms: number): Promise<void> => {
  return new Promise((resolve) => setTimeout(resolve, ms));
};

export async function withRetry<T>(
  fn: (signal?: AbortSignal) => Promise<T>,
  maxRetries = 3,
  delay = 1000,
  options?: {
    maxTotalWaitMs?: number;
    timeoutPerAttemptMs?: number;
    retryableStatusCodes?: number[];
  },
): Promise<T> {
  const maxTotalWaitMs = options?.maxTotalWaitMs ?? 5 * 60 * 1000;
  const timeoutPerAttemptMs = options?.timeoutPerAttemptMs ?? 0;
  const retryableStatusCodes = options?.retryableStatusCodes ?? [
    429, 500, 502, 503, 504,
  ];

  let lastError: any = null;
  let totalWait = 0;

  for (let attempt = 0; attempt < maxRetries; attempt++) {
    const attemptNum = attempt + 1;
    const controller = new AbortController();
    try {
      const call = (async () => {
        if (fn.length >= 1) return await fn(controller.signal);
        return await fn();
      })();

      if (timeoutPerAttemptMs && timeoutPerAttemptMs > 0) {
        const timeoutPromise = new Promise<never>((_, reject) => {
          const id = setTimeout(() => {
            try {
              controller.abort();
            } catch {}
            reject(new Error('Operation timed out'));
          }, timeoutPerAttemptMs);
          void id;
        });
        return (await Promise.race([call, timeoutPromise])) as T;
      }

      return await call;
    } catch (error) {
      lastError = error;

      const fnName = (fn as any).name || 'anonymous';
      const errName = error && error.name ? error.name : typeof error;
      const errMsg = error && error.message ? error.message : String(error);
      console.error(
        `withRetry: attempt=${attemptNum} fn=${fnName} error=${errName} message=${errMsg}`,
      );
      if (error && error.stack) console.error(error.stack);

      const retryable = isRetryableError(error, retryableStatusCodes);
      if (!retryable) {
        throw error;
      }

      if (attempt < maxRetries - 1) {
        let waitTime: number;
        const retryAfter = extractRetryAfterMs(error);
        if (retryAfter && retryAfter > 0) {
          waitTime = retryAfter + 2000;
          console.log(
            `Rate limit or server request suggested wait ${Math.round(waitTime / 1000)}s`,
          );
        } else {
          waitTime = delay * Math.pow(2, attempt);
        }

        if (maxTotalWaitMs > 0 && totalWait + waitTime > maxTotalWaitMs) {
          console.error(
            `withRetry: would exceed maxTotalWaitMs (${maxTotalWaitMs}ms), aborting`,
          );
          break;
        }

        totalWait += waitTime;
        await sleep(waitTime);
      }
    }
  }

  throw lastError || new Error('Unknown error during retry');
}

function isRetryableError(error: any, retryableStatusCodes: number[]): boolean {
  try {
    if (!error) return false;
    const status =
      error.status ||
      error.statusCode ||
      (error.response && (error.response.status || error.response.statusCode));
    if (typeof status === 'number' && retryableStatusCodes.includes(status))
      return true;

    const code = error.code || (error.cause && error.cause.code);
    if (typeof code === 'string') {
      const networkErrors = [
        'ECONNRESET',
        'ECONNREFUSED',
        'ETIMEDOUT',
        'ENOTFOUND',
        'EAI_AGAIN',
      ];
      if (networkErrors.includes(code)) return true;
    }

    const name = error.name || '';
    if (/fetcherror/i.test(name) || /networkerror/i.test(name)) return true;

    if (error.message && /network|timeout|connect|ECONN/i.test(error.message))
      return true;

    return false;
  } catch {
    return false;
  }
}

function normalizeHeaders(headers: any): Record<string, string> {
  const result: Record<string, string> = {};
  if (!headers) return result;
  if (typeof headers.get === 'function') {
    try {
      // common header keys we may need
      const keys = [
        'retry-after-ms',
        'retry-after',
        'x-ratelimit-reset-tokens',
      ];
      for (const k of keys) {
        const v = headers.get(k);
        if (v) result[k.toLowerCase()] = String(v);
      }
      return result;
    } catch {}
  }

  if (typeof headers === 'object') {
    for (const key of Object.keys(headers)) {
      const val = headers[key];
      if (typeof val === 'string') result[key.toLowerCase()] = val;
      else if (typeof val === 'number') result[key.toLowerCase()] = String(val);
      else if (Array.isArray(val) && val.length)
        result[key.toLowerCase()] = String(val[0]);
    }
  }
  return result;
}

function extractRetryAfterMs(error: any): number | null {
  try {
    if (!error) return null;

    const hdrSource =
      error.headers || (error.response && error.response.headers) || null;
    const headers = normalizeHeaders(hdrSource);

    if (headers['x-ratelimit-reset-tokens']) {
      const parsed = parseResetTime(headers['x-ratelimit-reset-tokens']);
      if (parsed && parsed > 0) return parsed;
    }

    if (headers['retry-after-ms']) {
      const parsed = parseInt(String(headers['retry-after-ms']), 10);
      if (!isNaN(parsed) && parsed > 0) return parsed;
    }

    if (headers['retry-after']) {
      const parsed = parseInt(String(headers['retry-after']), 10);
      if (!isNaN(parsed) && parsed > 0) return parsed * 1000;
    }

    if (error.message && typeof error.message === 'string') {
      const match = error.message.match(/try again in (\d+)ms/i);
      if (match && match[1]) {
        const parsed = parseInt(match[1], 10);
        if (!isNaN(parsed) && parsed > 0) return parsed;
      }
    }
  } catch {}
  return null;
}

export function getMimeType(filename: string): string {
  const ext = filename.toLowerCase().split('.').pop() || '';

  const mimeTypes: Record<string, string> = {
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    png: 'image/png',
    gif: 'image/gif',
    webp: 'image/webp',
  };

  return mimeTypes[ext] || 'image/jpeg';
}

export function formatDuration(seconds: number): string {
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = Math.floor(seconds % 60);

  const parts: string[] = [];

  if (hours > 0) parts.push(`${hours}h`);
  if (minutes > 0) parts.push(`${minutes}m`);
  if (secs > 0 || parts.length === 0) parts.push(`${secs}s`);

  return parts.join(' ');
}

function parseResetTime(timeStr: string): number | null {
  try {
    let totalMs = 0;

    const hoursMatch = timeStr.match(/(\d+)h/);
    if (hoursMatch) totalMs += parseInt(hoursMatch[1], 10) * 3600 * 1000;

    const minutesMatch = timeStr.match(/(\d+)m/);
    if (minutesMatch) totalMs += parseInt(minutesMatch[1], 10) * 60 * 1000;

    const secondsMatch = timeStr.match(/([\d.]+)s/);
    if (secondsMatch) totalMs += parseFloat(secondsMatch[1]) * 1000;

    if (timeStr.includes('ms') && !timeStr.includes('s')) {
      const msMatch = timeStr.match(/(\d+)ms/);
      if (msMatch) totalMs += parseInt(msMatch[1], 10);
    }

    return totalMs > 0 ? totalMs : null;
  } catch {
    return null;
  }
}
