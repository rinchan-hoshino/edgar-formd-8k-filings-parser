import * as cheerio from 'cheerio';
import type { SecHttpClient } from './rate-limiter.js';
import { normalizeCik, stripCikLeadingZeros } from './tickers.js';

export interface SecSubmissionsRecent {
    accessionNumber: string[];
    filingDate: string[];
    reportDate: string[];
    acceptanceDateTime?: string[];
    act?: string[];
    form: string[];
    fileNumber?: string[];
    filmNumber?: string[];
    items: (string | string[])[];
    size?: number[];
    isXBRL?: number[];
    isInlineXBRL?: number[];
    primaryDocument: string[];
    primaryDocDescription: string[];
}

export interface SecSubmissionsResponse {
    cik: string;
    entityType?: string;
    sic?: string;
    sicDescription?: string;
    name: string;
    tickers?: string[];
    exchanges?: string[];
    stateOfIncorporation?: string;
    addresses?: {
        business?: {
            city?: string | null;
            stateOrCountry?: string | null;
        };
    };
    filings: {
        recent: SecSubmissionsRecent;
    };
}

export function accessionNoDashes(accessionNumber: string): string {
    return accessionNumber.replace(/-/g, '');
}

export function buildSecIndexUrl(cik: string, accessionNumber: string): string {
    const unpaddedCik = stripCikLeadingZeros(cik);
    const accNoDash = accessionNoDashes(accessionNumber);
    return `https://www.sec.gov/Archives/edgar/data/${unpaddedCik}/${accNoDash}/${accessionNumber}-index.htm`;
}

export function buildSecFilingUrl(
    cik: string,
    accessionNumber: string,
    primaryDocument?: string | null,
): string {
    if (!primaryDocument || !primaryDocument.trim()) {
        return buildSecIndexUrl(cik, accessionNumber);
    }
    const unpaddedCik = stripCikLeadingZeros(cik);
    const accNoDash = accessionNoDashes(accessionNumber);
    const cleanedDoc = primaryDocument.trim().replace(/^\/+/, '');
    return `https://www.sec.gov/Archives/edgar/data/${unpaddedCik}/${accNoDash}/${cleanedDoc}`;
}

export function buildFormDXmlUrl(cik: string, accessionNumber: string, filename = 'primary_doc.xml'): string {
    const unpaddedCik = stripCikLeadingZeros(cik);
    const accNoDash = accessionNoDashes(accessionNumber);
    return `https://www.sec.gov/Archives/edgar/data/${unpaddedCik}/${accNoDash}/${filename}`;
}

export async function fetchCompanySubmissions(
    client: SecHttpClient,
    cik: string,
): Promise<SecSubmissionsResponse> {
    const padded = normalizeCik(cik);
    const url = `https://data.sec.gov/submissions/CIK${padded}.json`;
    return client.fetchJson<SecSubmissionsResponse>(url);
}

/**
 * Normalizes SEC submission `items` entry (which may be a comma-separated string or string array).
 */
export function normalizeSubmissionItems(raw: string | string[] | undefined | null): string[] {
    if (!raw) return [];
    if (Array.isArray(raw)) {
        return raw.map((s) => String(s).trim()).filter(Boolean);
    }
    return String(raw)
        .split(/[,;\s]+/)
        .map((s) => s.trim())
        .filter(Boolean);
}

/**
 * Converts raw SEC HTML/text filing into a clean plain-text excerpt suitable for LLM analysis.
 */
export function htmlToCleanExcerpt(rawHtml: string, maxChars: number): string {
    const $ = cheerio.load(rawHtml);
    $('script, style, noscript, ix\\:header, ix\\:hidden, head').remove();
    const text = $.root()
        .text()
        .replace(/\u00a0/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();

    if (text.length <= maxChars) {
        return text;
    }
    return `${text.slice(0, Math.max(0, maxChars - 1)).trimEnd()}…`;
}
