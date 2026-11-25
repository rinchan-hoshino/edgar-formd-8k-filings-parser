import type { SecHttpClient } from './rate-limiter.js';

export const COMPANY_TICKERS_URL = 'https://www.sec.gov/files/company_tickers.json';

export interface CompanyTickerEntry {
    cik: string;
    ticker: string;
    title: string;
}

interface RawSecTickerItem {
    cik_str: number | string;
    ticker: string;
    title: string;
}

/**
 * Normalizes any CIK representation (e.g., 320193, "320193", "CIK0000320193", "0000320193")
 * into SEC EDGAR's canonical 10-digit zero-padded string ("0000320193").
 */
export function normalizeCik(raw: string | number): string {
    const cleaned = String(raw)
        .trim()
        .replace(/^CIK/i, '')
        .replace(/^0+/, '');

    if (!/^\d+$/.test(cleaned) || cleaned.length > 10) {
        throw new Error(`Invalid CIK format: "${raw}"`);
    }

    return cleaned.padStart(10, '0');
}

/**
 * Converts a 10-digit CIK ("0000320193") to its unpadded numeric string ("320193")
 * used in SEC Archives URL paths.
 */
export function stripCikLeadingZeros(cik: string): string {
    const normalized = normalizeCik(cik);
    return normalized.replace(/^0+/, '') || '0';
}

export function isCikLike(input: string): boolean {
    const trimmed = input.trim();
    return /^(?:CIK)?\d{1,10}$/i.test(trimmed);
}

/**
 * Resolves US stock tickers (e.g. "AAPL", "NVDA") and CIKs via SEC's official
 * company_tickers.json mapping with in-memory caching.
 */
export class TickerResolver {
    private byTicker: Map<string, CompanyTickerEntry> | null = null;
    private byCik: Map<string, CompanyTickerEntry> | null = null;
    private loadingPromise: Promise<void> | null = null;

    constructor(private readonly client: SecHttpClient) {}

    async ensureLoaded(): Promise<void> {
        if (this.byTicker && this.byCik) {
            return;
        }
        if (!this.loadingPromise) {
            this.loadingPromise = this.loadTickers().catch((err) => {
                this.loadingPromise = null;
                throw err;
            });
        }
        await this.loadingPromise;
    }

    private async loadTickers(): Promise<void> {
        const raw = await this.client.fetchJson<Record<string, RawSecTickerItem>>(COMPANY_TICKERS_URL);
        const byTicker = new Map<string, CompanyTickerEntry>();
        const byCik = new Map<string, CompanyTickerEntry>();

        for (const item of Object.values(raw)) {
            if (!item || item.cik_str === undefined || !item.ticker) {
                continue;
            }
            try {
                const cik = normalizeCik(item.cik_str);
                const ticker = item.ticker.trim().toUpperCase();
                const entry: CompanyTickerEntry = {
                    cik,
                    ticker,
                    title: item.title?.trim() ?? ticker,
                };
                if (!byTicker.has(ticker)) {
                    byTicker.set(ticker, entry);
                }
                if (!byCik.has(cik)) {
                    byCik.set(cik, entry);
                }
            } catch {
                // Skip malformed rows if any
            }
        }

        this.byTicker = byTicker;
        this.byCik = byCik;
    }

    async resolve(tickerOrCik: string): Promise<{ cik: string; ticker: string | null; title: string | null }> {
        const trimmed = tickerOrCik.trim();
        if (!trimmed) {
            throw new Error('Ticker or CIK cannot be empty.');
        }

        if (isCikLike(trimmed)) {
            const cik = normalizeCik(trimmed);
            try {
                await this.ensureLoaded();
                const found = this.byCik?.get(cik);
                if (found) {
                    return { cik, ticker: found.ticker, title: found.title };
                }
            } catch {
                // If ticker map fails to load, CIK is still usable directly
            }
            return { cik, ticker: null, title: null };
        }

        await this.ensureLoaded();
        const upper = trimmed.toUpperCase();
        const found = this.byTicker?.get(upper);
        if (!found) {
            throw new Error(`Ticker "${tickerOrCik}" not found in SEC company_tickers.json`);
        }
        return { cik: found.cik, ticker: found.ticker, title: found.title };
    }

    async lookupTickerByCik(cik: string): Promise<string | null> {
        try {
            const normalized = normalizeCik(cik);
            await this.ensureLoaded();
            return this.byCik?.get(normalized)?.ticker ?? null;
        } catch {
            return null;
        }
    }
}
