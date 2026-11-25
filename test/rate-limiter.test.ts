import { describe, expect, it, vi } from 'vitest';
import {
    DEFAULT_SEC_USER_AGENT,
    SecHttpClient,
    SecHttpError,
    TokenBucketRateLimiter,
} from '../src/sec/rate-limiter.js';

describe('TokenBucketRateLimiter & SecHttpClient', () => {
    it('paces requests strictly at <= 6 req/s', async () => {
        let clock = 1000;
        const sleeps: number[] = [];
        const limiter = new TokenBucketRateLimiter({
            maxRequestsPerSecond: 6,
            now: () => clock,
            sleep: async (ms) => {
                sleeps.push(ms);
                clock += ms;
            },
        });

        await limiter.acquire();
        await limiter.acquire();
        await limiter.acquire();

        // First request runs immediately, subsequent requests wait >= ceil(1000/6) = 167ms
        expect(sleeps.length).toBe(2);
        expect(sleeps[0]).toBeGreaterThanOrEqual(167);
        expect(sleeps[1]).toBeGreaterThanOrEqual(167);
    });

    it('retries on 429 and 503 with backoff and sends compliant User-Agent', async () => {
        const sleepCalls: number[] = [];
        let attempt = 0;

        const fetchMock = vi.fn(async (_url: string, init?: RequestInit) => {
            attempt += 1;
            const headers = init?.headers as Record<string, string>;
            expect(headers['User-Agent']).toBe(DEFAULT_SEC_USER_AGENT);

            if (attempt === 1) {
                return new Response('Rate limited', {
                    status: 429,
                    headers: { 'Retry-After': '1' },
                });
            }
            if (attempt === 2) {
                return new Response('Service Unavailable', { status: 503 });
            }
            return new Response(JSON.stringify({ ok: true }), { status: 200 });
        });

        const client = new SecHttpClient({
            fetchImpl: fetchMock as unknown as typeof fetch,
            sleep: async (ms) => {
                sleepCalls.push(ms);
            },
            now: () => 0,
            baseBackoffMs: 200,
        });

        const data = await client.fetchJson<{ ok: boolean }>('https://data.sec.gov/test.json');
        expect(data).toEqual({ ok: true });
        expect(fetchMock).toHaveBeenCalledTimes(3);
        expect(sleepCalls).toContain(1000); // Retry-After: 1s respected
        expect(client.getStats()).toEqual({
            totalRequests: 3,
            retriedRequests: 2,
            failedRequests: 0,
        });
    });

    it('fails fast on non-retryable 404 without retrying', async () => {
        const fetchMock = vi.fn(async () => new Response('Not found', { status: 404 }));

        const client = new SecHttpClient({
            userAgent: 'CustomApp/2.0 (team@example.com)',
            fetchImpl: fetchMock as unknown as typeof fetch,
            sleep: async () => {},
            now: () => 0,
        });

        await expect(client.fetchText('https://data.sec.gov/missing.json')).rejects.toThrow(
            SecHttpError,
        );
        expect(fetchMock).toHaveBeenCalledTimes(1);
        expect(client.getStats().failedRequests).toBe(1);
        expect(client.getStats().retriedRequests).toBe(0);
    });
});
