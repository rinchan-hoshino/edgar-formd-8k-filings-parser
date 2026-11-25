import { describe, expect, it, vi } from 'vitest';
import { SecHttpClient } from '../src/sec/rate-limiter.js';
import {
    isCikLike,
    normalizeCik,
    stripCikLeadingZeros,
    TickerResolver,
} from '../src/sec/tickers.js';

describe('CIK normalization & TickerResolver', () => {
    it('normalizes various CIK formats to 10-digit zero-padded strings', () => {
        expect(normalizeCik(320193)).toBe('0000320193');
        expect(normalizeCik('320193')).toBe('0000320193');
        expect(normalizeCik('0000320193')).toBe('0000320193');
        expect(normalizeCik('CIK0001045810')).toBe('0001045810');
        expect(normalizeCik('cik1045810')).toBe('0001045810');
    });

    it('throws on invalid CIK values', () => {
        expect(() => normalizeCik('')).toThrow();
        expect(() => normalizeCik('AAPL')).toThrow();
        expect(() => normalizeCik('12345678901')).toThrow();
    });

    it('strips leading zeros for SEC Archives URL paths', () => {
        expect(stripCikLeadingZeros('0000320193')).toBe('320193');
        expect(stripCikLeadingZeros('0001045810')).toBe('1045810');
    });

    it('distinguishes CIK-like strings from stock tickers', () => {
        expect(isCikLike('320193')).toBe(true);
        expect(isCikLike('CIK0000320193')).toBe(true);
        expect(isCikLike('AAPL')).toBe(false);
        expect(isCikLike('BRK-B')).toBe(false);
    });

    it('caches company_tickers.json and resolves tickers & CIKs accurately', async () => {
        const fetchMock = vi.fn(async () =>
            new Response(
                JSON.stringify({
                    '0': { cik_str: 320193, ticker: 'AAPL', title: 'Apple Inc.' },
                    '1': { cik_str: 1045810, ticker: 'NVDA', title: 'NVIDIA CORP' },
                }),
                { status: 200 },
            ),
        );

        const client = new SecHttpClient({
            fetchImpl: fetchMock as unknown as typeof fetch,
            sleep: async () => {},
        });
        const resolver = new TickerResolver(client);

        const aapl = await resolver.resolve('aapl');
        expect(aapl).toEqual({ cik: '0000320193', ticker: 'AAPL', title: 'Apple Inc.' });

        const nvda = await resolver.resolve('0001045810');
        expect(nvda).toEqual({ cik: '0001045810', ticker: 'NVDA', title: 'NVIDIA CORP' });

        const tickerFromCik = await resolver.lookupTickerByCik('320193');
        expect(tickerFromCik).toBe('AAPL');

        // Must only fetch company_tickers.json once due to in-memory caching
        expect(fetchMock).toHaveBeenCalledTimes(1);
    });
});
