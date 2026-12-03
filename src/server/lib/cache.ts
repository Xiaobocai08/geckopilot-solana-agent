interface CacheEntry<T> {
  value: T;
  fetchedAtMs: number;
  expiresAtMs: number;
  latencyMs: number;
}

export interface CachedResult<T> {
  value: T;
  fetchedAt: string;
  cacheHit: boolean;
  ageSeconds: number;
  latencyMs: number;
}

/**
 * In-memory TTL cache with in-flight request deduplication and stale-while-error fallback.
 * Prevents CoinGecko / GeckoTerminal 429 bursts while preserving exact data provenance timestamps.
 */
export class TtlCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<CachedResult<unknown>>>();

  async getOrFetch<T>(
    key: string,
    ttlMs: number,
    fetcher: () => Promise<{ value: T; latencyMs: number }>,
  ): Promise<CachedResult<T>> {
    const now = Date.now();
    const existing = this.store.get(key) as CacheEntry<T> | undefined;

    if (existing && now < existing.expiresAtMs) {
      return {
        value: existing.value,
        fetchedAt: new Date(existing.fetchedAtMs).toISOString(),
        cacheHit: true,
        ageSeconds: Math.max(0, Math.round((now - existing.fetchedAtMs) / 1000)),
        latencyMs: existing.latencyMs,
      };
    }

    const pending = this.inflight.get(key) as Promise<CachedResult<T>> | undefined;
    if (pending) {
      return pending;
    }

    const promise = (async (): Promise<CachedResult<T>> => {
      try {
        const { value, latencyMs } = await fetcher();
        const fetchedAtMs = Date.now();
        this.store.set(key, {
          value,
          fetchedAtMs,
          expiresAtMs: fetchedAtMs + ttlMs,
          latencyMs,
        });
        return {
          value,
          fetchedAt: new Date(fetchedAtMs).toISOString(),
          cacheHit: false,
          ageSeconds: 0,
          latencyMs,
        };
      } catch (err) {
        // Stale-while-error fallback when an upstream API rate-limits transiently
        if (existing) {
          return {
            value: existing.value,
            fetchedAt: new Date(existing.fetchedAtMs).toISOString(),
            cacheHit: true,
            ageSeconds: Math.max(0, Math.round((Date.now() - existing.fetchedAtMs) / 1000)),
            latencyMs: existing.latencyMs,
          };
        }
        throw err;
      } finally {
        this.inflight.delete(key);
      }
    })();

    this.inflight.set(key, promise as Promise<CachedResult<unknown>>);
    return promise;
  }

  clear(): void {
    this.store.clear();
  }
}

export const sharedCache = new TtlCache();
