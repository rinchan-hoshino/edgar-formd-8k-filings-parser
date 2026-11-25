import { CompanyFilingSchema, type CompanyFiling } from '../schema.js';
import { map8KItems } from './item-codes.js';
import type { SecHttpClient } from './rate-limiter.js';
import {
    buildSecFilingUrl,
    buildSecIndexUrl,
    fetchCompanySubmissions,
    normalizeSubmissionItems,
} from './submissions.js';
import type { TickerResolver } from './tickers.js';

export interface FetchCompanyFilingsOptions {
    tickersOrCiks: string[];
    formTypes: string[];
    startDate?: string;
    endDate?: string;
    maxResults: number;
}

export async function fetchCompanyFilings(
    client: SecHttpClient,
    tickerResolver: TickerResolver,
    options: FetchCompanyFilingsOptions,
): Promise<CompanyFiling[]> {
    if (options.tickersOrCiks.length === 0) {
        throw new Error(
            "Mode 'company_filings' requires at least one ticker or CIK in 'tickersOrCiks' (e.g. ['AAPL', 'NVDA']).",
        );
    }

    const allowedForms = new Set(options.formTypes.map((f) => f.trim().toUpperCase()).filter(Boolean));
    const results: CompanyFiling[] = [];
    const seenAccessions = new Set<string>();

    const perTargetCap = Math.max(1, Math.ceil(options.maxResults / options.tickersOrCiks.length));

    for (const target of options.tickersOrCiks) {
        if (results.length >= options.maxResults) break;

        const resolved = await tickerResolver.resolve(target);
        const submissions = await fetchCompanySubmissions(client, resolved.cik);
        const recent = submissions.filings?.recent;
        if (!recent) continue;

        let targetCount = 0;
        const total = recent.accessionNumber.length;

        for (let i = 0; i < total; i++) {
            if (results.length >= options.maxResults || targetCount >= perTargetCap) {
                break;
            }

            const form = recent.form[i]?.trim();
            if (!form) continue;
            if (allowedForms.size > 0 && !allowedForms.has(form.toUpperCase())) {
                continue;
            }

            const filingDate = recent.filingDate[i];
            if (!filingDate) continue;
            if (options.startDate && filingDate < options.startDate) continue;
            if (options.endDate && filingDate > options.endDate) continue;

            const accessionNumber = recent.accessionNumber[i];
            if (!accessionNumber || seenAccessions.has(accessionNumber)) continue;
            seenAccessions.add(accessionNumber);

            const primaryDocument = recent.primaryDocument?.[i] || null;
            const items = normalizeSubmissionItems(recent.items?.[i]);
            const itemLabels = form.startsWith('8-K') ? map8KItems(items) : [];

            const record = CompanyFilingSchema.parse({
                mode: 'company_filings',
                formType: form,
                issuerName: submissions.name || resolved.title || resolved.cik,
                cik: resolved.cik,
                ticker: submissions.tickers?.[0] ?? resolved.ticker ?? null,
                sic: submissions.sic || null,
                sicDescription: submissions.sicDescription || null,
                exchanges: (submissions.exchanges ?? []).filter(Boolean),
                filingDate,
                reportDate: recent.reportDate?.[i] || null,
                accessionNumber,
                primaryDocument,
                primaryDocDescription: recent.primaryDocDescription?.[i] || null,
                items,
                itemLabels,
                secFilingUrl: buildSecFilingUrl(resolved.cik, accessionNumber, primaryDocument),
                secIndexUrl: buildSecIndexUrl(resolved.cik, accessionNumber),
                extractedAt: new Date().toISOString(),
            });

            results.push(record);
            targetCount += 1;
        }
    }

    return results;
}
