export const DEFAULT_SEC_USER_AGENT =
    'SecEdgarFilingsIntelligence/1.0 (open-source-research@sec-edgar-intelligence.dev)';

export interface RateLimiterOptions {
    /** Maximum requests per second. SEC Fair Access allows up to 10 req/s; we default to 6 req/s for safety. */
    maxRequestsPerSecond?: number;
    /** Optional clock function for deterministic testing. */
    now?: () => number;
    /** Optional sleep function for deterministic testing. */
    sleep?: (ms: number) => Promise<void>;
}

/**
 * Serialized token-bucket rate limiter that guarantees request cadence stays strictly <= maxRequestsPerSecond.
 */
export class TokenBucketRateLimiter {
    private readonly minIntervalMs: number;
    private readonly now: () => number;
    private readonly sleep: (ms: number) => Promise<void>;
    private nextAllowedAt = 0;
    private queue: Promise<void> = Promise.resolve();

    constructor(options: RateLimiterOptions = {}) {
        const rps = Math.min(Math.max(options.maxRequestsPerSecond ?? 6, 1), 6);
        this.minIntervalMs = Math.ceil(1000 / rps);
        this.now = options.now ?? (() => Date.now());
        this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
    }

    async acquire(): Promise<void> {
        const run = this.queue.then(async () => {
            const current = this.now();
            const waitMs = Math.max(0, this.nextAllowedAt - current);
            if (waitMs > 0) {
                await this.sleep(waitMs);
            }
            this.nextAllowedAt = Math.max(this.now(), this.nextAllowedAt) + this.minIntervalMs;
        });
        this.queue = run.catch(() => {});
        return run;
    }
}

export interface SecHttpClientOptions {
    userAgent?: string;
    maxRequestsPerSecond?: number;
    maxRetries?: number;
    baseBackoffMs?: number;
    timeoutMs?: number;
    fetchImpl?: typeof fetch;
    sleep?: (ms: number) => Promise<void>;
    now?: () => number;
}

export interface SecHttpStats {
    totalRequests: number;
    retriedRequests: number;
    failedRequests: number;
}

const RETRYABLE_STATUS_CODES = new Set([429, 500, 502, 503, 504]);

export class SecHttpError extends Error {
    constructor(
        message: string,
        public readonly status: number,
        public readonly url: string,
    ) {
        super(message);
        this.name = 'SecHttpError';
    }
}

export class SecHttpClient {
    public readonly userAgent: string;
    private readonly limiter: TokenBucketRateLimiter;
    private readonly maxRetries: number;
    private readonly baseBackoffMs: number;
    private readonly timeoutMs: number;
    private readonly fetchImpl: typeof fetch;
    private readonly sleep: (ms: number) => Promise<void>;
    private stats: SecHttpStats = {
        totalRequests: 0,
        retriedRequests: 0,
        failedRequests: 0,
    };

    constructor(options: SecHttpClientOptions = {}) {
        this.userAgent = options.userAgent?.trim() || DEFAULT_SEC_USER_AGENT;
        this.sleep = options.sleep ?? ((ms) => new Promise((resolve) => setTimeout(resolve, ms)));
        this.limiter = new TokenBucketRateLimiter({
            maxRequestsPerSecond: options.maxRequestsPerSecond ?? 6,
            now: options.now,
            sleep: this.sleep,
        });
        this.maxRetries = options.maxRetries ?? 4;
        this.baseBackoffMs = options.baseBackoffMs ?? 500;
        this.timeoutMs = options.timeoutMs ?? 15_000;
        this.fetchImpl = options.fetchImpl ?? fetch;
    }

    getStats(): SecHttpStats {
        return { ...this.stats };
    }

    async fetchText(url: string, accept = '*/*'): Promise<string> {
        let lastError: Error | null = null;

        for (let attempt = 0; attempt <= this.maxRetries; attempt++) {
            await this.limiter.acquire();
            this.stats.totalRequests += 1;

            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), this.timeoutMs);

            try {
                const response = await this.fetchImpl(url, {
                    headers: {
                        'User-Agent': this.userAgent,
                        Accept: accept,
                        'Accept-Encoding': 'gzip, deflate',
                    },
                    signal: controller.signal,
                });

                clearTimeout(timer);

                if (response.ok) {
                    return await response.text();
                }

                const retryable = RETRYABLE_STATUS_CODES.has(response.status);
                const err = new SecHttpError(
                    `SEC EDGAR HTTP ${response.status} for ${url}`,
                    response.status,
                    url,
                );

                if (!retryable || attempt === this.maxRetries) {
                    this.stats.failedRequests += 1;
                    throw err;
                }

                this.stats.retriedRequests += 1;
                const retryAfterHeader = response.headers.get('retry-after');
                const delayMs = this.computeBackoffMs(attempt, retryAfterHeader);
                await this.sleep(delayMs);
            } catch (err) {
                clearTimeout(timer);
                if (err instanceof SecHttpError) {
                    throw err;
                }
                lastError = err instanceof Error ? err : new Error(String(err));
                if (attempt === this.maxRetries) {
                    this.stats.failedRequests += 1;
                    throw lastError;
                }
                this.stats.retriedRequests += 1;
                await this.sleep(this.computeBackoffMs(attempt, null));
            }
        }

        this.stats.failedRequests += 1;
        throw lastError ?? new Error(`Failed to fetch ${url}`);
    }

    async fetchJson<T>(url: string): Promise<T> {
        const text = await this.fetchText(url, 'application/json');
        return JSON.parse(text) as T;
    }

    private computeBackoffMs(attempt: number, retryAfterHeader: string | null): number {
        if (retryAfterHeader) {
            const parsedSeconds = Number(retryAfterHeader);
            if (Number.isFinite(parsedSeconds) && parsedSeconds > 0) {
                return Math.min(parsedSeconds * 1000, 15_000);
            }
        }
        const exp = this.baseBackoffMs * Math.pow(2, attempt);
        const jitter = Math.floor(Math.random() * 150);
        return Math.min(exp + jitter, 15_000);
    }
}
