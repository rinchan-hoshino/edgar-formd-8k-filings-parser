import { Actor, log } from 'apify';
import { chargeFilingsExtracted } from './billing.js';
import {
    parseActorInput,
    resolveDateWindow,
    type FilingRecord,
    type ModeSummary,
    type RunSummary,
} from './schema.js';
import { fetchCompanyFilings } from './sec/company-filings.js';
import { fetchForm8KEvents } from './sec/form-8k.js';
import { fetchFormDFundings } from './sec/form-d.js';
import { SecHttpClient } from './sec/rate-limiter.js';
import { TickerResolver } from './sec/tickers.js';

await Actor.init();

try {
    const startedAt = new Date();
    const rawInput = await Actor.getInput();
    const input = parseActorInput(rawInput);
    const dateWindow = resolveDateWindow(input, startedAt);

    log.info(
        `Starting SEC EDGAR Filings Intelligence: modes=[${input.modes.join(', ')}], window=${dateWindow.startDate}..${dateWindow.endDate}, maxResults=${input.maxResults}`,
    );

    const httpClient = new SecHttpClient({
        userAgent: input.userAgent,
        maxRequestsPerSecond: 6,
    });
    const tickerResolver = new TickerResolver(httpClient);

    const allFilings: FilingRecord[] = [];
    const modeSummaries: ModeSummary[] = [];

    for (let i = 0; i < input.modes.length; i++) {
        const mode = input.modes[i];
        const remaining = input.maxResults - allFilings.length;
        if (remaining <= 0) {
            modeSummaries.push({ mode, status: 'empty', count: 0, error: null });
            continue;
        }
        const modesLeft = input.modes.length - i;
        const modeBudget = Math.max(1, Math.ceil(remaining / modesLeft));

        try {
            let modeRecords: FilingRecord[] = [];

            if (mode === 'form_d') {
                modeRecords = await fetchFormDFundings(httpClient, tickerResolver, {
                    startDate: dateWindow.startDate,
                    endDate: dateWindow.endDate,
                    keyword: input.keyword,
                    states: input.states,
                    maxResults: modeBudget,
                });
            } else if (mode === 'form_8k') {
                modeRecords = await fetchForm8KEvents(httpClient, tickerResolver, {
                    tickersOrCiks: input.tickersOrCiks,
                    keyword: input.keyword,
                    states: input.states,
                    itemCodes: input.itemCodes,
                    startDate: dateWindow.startDate,
                    endDate: dateWindow.endDate,
                    maxResults: modeBudget,
                    includeDocumentExcerpt: input.includeDocumentExcerpt,
                    maxExcerptChars: input.maxExcerptChars,
                });
            } else if (mode === 'company_filings') {
                modeRecords = await fetchCompanyFilings(httpClient, tickerResolver, {
                    tickersOrCiks: input.tickersOrCiks,
                    formTypes: input.formTypes,
                    startDate: input.startDate,
                    endDate: input.endDate,
                    maxResults: modeBudget,
                });
            }

            allFilings.push(...modeRecords);
            modeSummaries.push({
                mode,
                status: modeRecords.length > 0 ? 'ok' : 'empty',
                count: modeRecords.length,
                error: null,
            });
            log.info(`[${mode}] extracted ${modeRecords.length} filing(s).`);
        } catch (err) {
            const message = err instanceof Error ? err.message : String(err);
            log.warning(`[${mode}] failed: ${message}`);
            modeSummaries.push({
                mode,
                status: 'error',
                count: 0,
                error: message,
            });
        }
    }

    if (allFilings.length > 0) {
        await Actor.pushData(allFilings);
    }

    const billing = await chargeFilingsExtracted(allFilings.length);
    const finishedAt = new Date();

    const runSummary: RunSummary = {
        startedAt: startedAt.toISOString(),
        finishedAt: finishedAt.toISOString(),
        durationMs: finishedAt.getTime() - startedAt.getTime(),
        dateWindow,
        modes: modeSummaries,
        totalFilingsPushed: allFilings.length,
        httpStats: httpClient.getStats(),
        billing,
    };

    await Actor.setValue('RUN_SUMMARY', runSummary);
    log.info(
        `Run complete: pushed ${runSummary.totalFilingsPushed} filings in ${runSummary.durationMs}ms (HTTP requests=${runSummary.httpStats.totalRequests}, retries=${runSummary.httpStats.retriedRequests}).`,
    );

    if (input.failOnEmpty && allFilings.length === 0) {
        await Actor.fail('0 SEC EDGAR filings extracted. Check RUN_SUMMARY in Key-Value Store.');
    } else {
        await Actor.exit();
    }
} catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    log.error(`Actor failed: ${message}`);
    await Actor.fail(message);
}
