import { Form8KFilingSchema, type Form8KFiling } from '../schema.js';
import { map8KItems, normalize8KItemCode } from './item-codes.js';
import { EFTS_SEARCH_URL } from './form-d.js';
import type { SecHttpClient } from './rate-limiter.js';
import {
    buildSecFilingUrl,
    buildSecIndexUrl,
    fetchCompanySubmissions,
    htmlToCleanExcerpt,
    normalizeSubmissionItems,
} from './submissions.js';
import { normalizeCik, type TickerResolver } from './tickers.js';

interface Efts8KHit {
    _id: string;
    _source: {
        ciks?: string[];
        display_names?: string[];
        file_date?: string;
        period_ending?: string | null;
        form?: string;
        adsh?: string;
        biz_states?: string[];
        sics?: string[];
        items?: string[];
        file_type?: string;
        file_description?: string | null;
        sequence?: number;
    };
}

interface Efts8KResponse {
    hits?: {
        hits?: Efts8KHit[];
    };
}

export interface FetchForm8KOptions {
    tickersOrCiks: string[];
    keyword?: string;
    states: string[];
    itemCodes: string[];
    startDate: string;
    endDate: string;
    maxResults: number;
    includeDocumentExcerpt: boolean;
    maxExcerptChars: number;
}

function cleanDisplayName(raw: string | undefined): string {
    if (!raw) return 'Unknown Issuer';
    return raw.replace(/\s*\(CIK\s+\d+\)\s*$/i, '').trim() || raw.trim();
}

function matchesItemFilter(items: string[], filterSet: Set<string>): boolean {
    if (filterSet.size === 0) return true;
    return items.some((code) => filterSet.has(normalize8KItemCode(code)));
}

async function fetchExcerptSafe(
    client: SecHttpClient,
    url: string,
    maxChars: number,
): Promise<string | null> {
    try {
        const html = await client.fetchText(url, 'text/html, text/plain');
        const cleaned = htmlToCleanExcerpt(html, maxChars);
        return cleaned.length > 0 ? cleaned : null;
    } catch {
        return null;
    }
}

async function fetch8KForTargets(
    client: SecHttpClient,
    tickerResolver: TickerResolver,
    options: FetchForm8KOptions,
    itemFilterSet: Set<string>,
): Promise<Form8KFiling[]> {
    const results: Form8KFiling[] = [];
    const seenAccessions = new Set<string>();
    const stateSet = new Set(options.states.map((s) => s.toUpperCase()));

    for (const target of options.tickersOrCiks) {
        if (results.length >= options.maxResults) break;

        const resolved = await tickerResolver.resolve(target);
        const submissions = await fetchCompanySubmissions(client, resolved.cik);
        const recent = submissions.filings?.recent;
        if (!recent) continue;

        const issuerState =
            submissions.addresses?.business?.stateOrCountry ??
            submissions.stateOfIncorporation ??
            null;

        if (stateSet.size > 0 && (!issuerState || !stateSet.has(issuerState.toUpperCase()))) {
            continue;
        }

        const count = recent.accessionNumber.length;
        for (let i = 0; i < count && results.length < options.maxResults; i++) {
            const form = recent.form[i];
            if (form !== '8-K' && form !== '8-K/A') continue;

            const filingDate = recent.filingDate[i];
            if (!filingDate || filingDate < options.startDate || filingDate > options.endDate) {
                continue;
            }

            const accessionNumber = recent.accessionNumber[i];
            if (!accessionNumber || seenAccessions.has(accessionNumber)) continue;

            const items = normalizeSubmissionItems(recent.items?.[i]);
            if (!matchesItemFilter(items, itemFilterSet)) continue;

            seenAccessions.add(accessionNumber);

            const primaryDoc = recent.primaryDocument?.[i] ?? null;
            const secFilingUrl = buildSecFilingUrl(resolved.cik, accessionNumber, primaryDoc);
            const secIndexUrl = buildSecIndexUrl(resolved.cik, accessionNumber);

            const documentExcerpt =
                options.includeDocumentExcerpt && primaryDoc
                    ? await fetchExcerptSafe(client, secFilingUrl, options.maxExcerptChars)
                    : null;

            const record = Form8KFilingSchema.parse({
                mode: 'form_8k',
                formType: form,
                issuerName: submissions.name || resolved.title || resolved.cik,
                cik: resolved.cik,
                ticker: submissions.tickers?.[0] ?? resolved.ticker ?? null,
                sic: submissions.sic || null,
                sicDescription: submissions.sicDescription || null,
                issuerState,
                filingDate,
                reportDate: recent.reportDate?.[i] || null,
                accessionNumber,
                items,
                itemLabels: map8KItems(items),
                primaryDocDescription: recent.primaryDocDescription?.[i] || null,
                documentExcerpt,
                secFilingUrl,
                secIndexUrl,
                extractedAt: new Date().toISOString(),
            });

            results.push(record);
        }
    }

    return results;
}

async function fetch8KMarketWide(
    client: SecHttpClient,
    tickerResolver: TickerResolver,
    options: FetchForm8KOptions,
    itemFilterSet: Set<string>,
): Promise<Form8KFiling[]> {
    const stateSet = new Set(options.states.map((s) => s.toUpperCase()));
    const fetchSize = Math.min(Math.max(options.maxResults * 3, 30), 100);

    const params = new URLSearchParams({
        forms: '8-K,8-K/A',
        dateRange: 'custom',
        startdt: options.startDate,
        enddt: options.endDate,
        from: '0',
        size: String(fetchSize),
    });

    if (options.keyword) {
        params.set('q', options.keyword);
    }

    const url = `${EFTS_SEARCH_URL}?${params.toString()}`;
    const response = await client.fetchJson<Efts8KResponse>(url);
    const hits = response.hits?.hits ?? [];

    // Prioritize primary 8-K documents (sequence === 1) over exhibits when deduplicating by accession
    const sortedHits = [...hits].sort((a, b) => {
        const aPrimary = a._source.sequence === 1 ? 0 : 1;
        const bPrimary = b._source.sequence === 1 ? 0 : 1;
        return aPrimary - bPrimary;
    });

    const results: Form8KFiling[] = [];
    const seenAccessions = new Set<string>();

    for (const hit of sortedHits) {
        if (results.length >= options.maxResults) break;

        const src = hit._source;
        const accessionNumber = src.adsh?.trim();
        const rawCik = src.ciks?.[0];
        if (!accessionNumber || !rawCik || seenAccessions.has(accessionNumber)) {
            continue;
        }

        const issuerState = src.biz_states?.[0] ?? null;
        if (stateSet.size > 0 && (!issuerState || !stateSet.has(issuerState.toUpperCase()))) {
            continue;
        }

        const items = (src.items ?? []).map((c) => normalize8KItemCode(c)).filter(Boolean);
        if (!matchesItemFilter(items, itemFilterSet)) continue;

        seenAccessions.add(accessionNumber);

        const cik = normalizeCik(rawCik);
        const docName = hit._id.includes(':') ? hit._id.split(':')[1] : null;
        const secFilingUrl = buildSecFilingUrl(cik, accessionNumber, docName);
        const secIndexUrl = buildSecIndexUrl(cik, accessionNumber);
        const ticker = await tickerResolver.lookupTickerByCik(cik);

        const documentExcerpt =
            options.includeDocumentExcerpt && docName
                ? await fetchExcerptSafe(client, secFilingUrl, options.maxExcerptChars)
                : null;

        const record = Form8KFilingSchema.parse({
            mode: 'form_8k',
            formType: src.form ?? '8-K',
            issuerName: cleanDisplayName(src.display_names?.[0]),
            cik,
            ticker,
            sic: src.sics?.[0] ?? null,
            sicDescription: null,
            issuerState,
            filingDate: src.file_date ?? options.endDate,
            reportDate: src.period_ending ?? null,
            accessionNumber,
            items,
            itemLabels: map8KItems(items),
            primaryDocDescription: src.file_description ?? null,
            documentExcerpt,
            secFilingUrl,
            secIndexUrl,
            extractedAt: new Date().toISOString(),
        });

        results.push(record);
    }

    return results;
}

export async function fetchForm8KEvents(
    client: SecHttpClient,
    tickerResolver: TickerResolver,
    options: FetchForm8KOptions,
): Promise<Form8KFiling[]> {
    const itemFilterSet = new Set(options.itemCodes.map((c) => normalize8KItemCode(c)).filter(Boolean));
    if (options.tickersOrCiks.length > 0) {
        return fetch8KForTargets(client, tickerResolver, options, itemFilterSet);
    }
    return fetch8KMarketWide(client, tickerResolver, options, itemFilterSet);
}
