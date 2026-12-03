import { EnvHttpProxyAgent, setGlobalDispatcher } from 'undici';

let proxyConfigured = false;

/**
 * Automatically honors standard HTTPS_PROXY / HTTP_PROXY environment variables
 * when present, without ever hardcoding a proxy host.
 */
export function initHttpTransport(): void {
  if (proxyConfigured) return;
  proxyConfigured = true;
  if (process.env.HTTPS_PROXY || process.env.HTTP_PROXY || process.env.https_proxy || process.env.http_proxy) {
    setGlobalDispatcher(new EnvHttpProxyAgent());
  }
}

export interface FetchJsonResult<T> {
  data: T;
  latencyMs: number;
  status: number;
}

export async function fetchJsonWithRetry<T>(
  url: string,
  init: RequestInit = {},
  options: { retries?: number; timeoutMs?: number } = {},
): Promise<FetchJsonResult<T>> {
  initHttpTransport();
  const retries = options.retries ?? 2;
  const timeoutMs = options.timeoutMs ?? 12_000;
  let lastError: Error | null = null;

  for (let attempt = 0; attempt <= retries; attempt++) {
    const start = Date.now();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch(url, {
        ...init,
        signal: controller.signal,
        headers: {
          Accept: 'application/json',
          'User-Agent': 'GeckoPilot/1.0 (+https://github.com/Xiaobocai08/geckopilot)',
          ...(init.headers || {}),
        },
      });
      clearTimeout(timer);
      const latencyMs = Date.now() - start;

      if (res.status === 429 || res.status >= 500) {
        const bodyText = await res.text().catch(() => '');
        lastError = new Error(`HTTP ${res.status} from ${url}: ${bodyText.slice(0, 180)}`);
        if (attempt < retries) {
          const backoffMs = 600 * Math.pow(2, attempt);
          await new Promise((r) => setTimeout(r, backoffMs));
          continue;
        }
        throw lastError;
      }

      if (!res.ok) {
        const bodyText = await res.text().catch(() => '');
        throw new Error(`HTTP ${res.status} from ${url}: ${bodyText.slice(0, 220)}`);
      }

      const data = (await res.json()) as T;
      return { data, latencyMs, status: res.status };
    } catch (err) {
      clearTimeout(timer);
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < retries) {
        const backoffMs = 500 * Math.pow(2, attempt);
        await new Promise((r) => setTimeout(r, backoffMs));
        continue;
      }
    }
  }

  throw lastError ?? new Error(`Failed to fetch ${url}`);
}
