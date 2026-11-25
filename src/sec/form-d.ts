import { XMLParser } from 'fast-xml-parser';
import { FormDFilingSchema, type FormDFiling, type RelatedPerson } from '../schema.js';
import type { SecHttpClient } from './rate-limiter.js';
import { buildFormDXmlUrl, buildSecIndexUrl } from './submissions.js';
import { normalizeCik, type TickerResolver } from './tickers.js';

export const EFTS_SEARCH_URL = 'https://efts.sec.gov/LATEST/search-index';

interface EftsHitSource {
    ciks?: string[];
    display_names?: string[];
    file_date?: string;
    form?: string;
    adsh?: string;
    biz_states?: string[];
    inc_states?: string[];
}

interface EftsHit {
    _id: string;
    _source: EftsHitSource;
}

interface EftsSearchResponse {
    hits?: {
        total?: { value: number };
        hits?: EftsHit[];
    };
}

const xmlParser = new XMLParser({
    ignoreAttributes: true,
    parseTagValue: false,
    trimValues: true,
    isArray: (tagName) =>
        tagName === 'relatedPersonInfo' ||
        tagName === 'relationship' ||
        tagName === 'item',
});

function asNonEmptyString(value: unknown): string | null {
    if (value === null || value === undefined) return null;
    const str = String(value).trim();
    if (!str || str.toLowerCase() === 'none') return null;
    return str;
}

function asBoolean(value: unknown): boolean {
    if (typeof value === 'boolean') return value;
    if (typeof value === 'string') {
        const lower = value.trim().toLowerCase();
        return lower === 'true' || lower === '1' || lower === 'yes';
    }
    return false;
}

function asNullableBoolean(value: unknown): boolean | null {
    if (value === null || value === undefined || value === '') return null;
    return asBoolean(value);
}

function asNullableNumber(value: unknown): number | null {
    if (value === null || value === undefined) return null;
    const str = String(value).trim().replace(/,/g, '');
    if (!str) return null;
    const num = Number(str);
    return Number.isFinite(num) ? num : null;
}

function parseOfferingAmount(value: unknown): number | 'Indefinite' | null {
    if (value === null || value === undefined) return null;
    const str = String(value).trim();
    if (!str) return null;
    if (str.toLowerCase() === 'indefinite') return 'Indefinite';
    return asNullableNumber(str);
}

function parseYearOfIncorporation(yearOfInc: Record<string, unknown> | undefined): string | null {
    if (!yearOfInc || typeof yearOfInc !== 'object') return null;
    const explicit = asNonEmptyString(yearOfInc.value);
    if (explicit) return explicit;
    if (asBoolean(yearOfInc.overFiveYears)) return 'Over Five Years';
    if (asBoolean(yearOfInc.yetToBeFormed)) return 'Yet to Be Formed';
    return null;
}

/**
 * Extracts ONLY public executive/director names and roles from Form D XML.
 * Strictly discards `<relatedPersonAddress>` (street1, street2, zipCode) and any personal contact info.
 */
function parseRelatedPersonsNonPii(rawList: unknown): RelatedPerson[] {
    if (!rawList || typeof rawList !== 'object') return [];
    const container = rawList as { relatedPersonInfo?: unknown };
    const entries = Array.isArray(container.relatedPersonInfo)
        ? container.relatedPersonInfo
        : container.relatedPersonInfo
          ? [container.relatedPersonInfo]
          : [];

    const results: RelatedPerson[] = [];
    for (const entry of entries) {
        if (!entry || typeof entry !== 'object') continue;
        const person = entry as Record<string, unknown>;
        const nameObj = (person.relatedPersonName ?? {}) as Record<string, unknown>;
        const nameParts = [
            asNonEmptyString(nameObj.firstName),
            asNonEmptyString(nameObj.middleName),
            asNonEmptyString(nameObj.lastName),
        ].filter((p): p is string => Boolean(p));

        const fullName = nameParts.join(' ').trim();
        if (!fullName) continue;

        const relList = (person.relatedPersonRelationshipList ?? {}) as Record<string, unknown>;
        const rawRels = Array.isArray(relList.relationship)
            ? relList.relationship
            : relList.relationship
              ? [relList.relationship]
              : [];
        const roles = rawRels
            .map((r) => asNonEmptyString(r))
            .filter((r): r is string => Boolean(r));

        results.push({
            name: fullName,
            roles,
            clarification: asNonEmptyString(person.relationshipClarification),
        });
    }

    return results;
}

export interface FormDXmlContext {
    filingDate: string;
    accessionNumber: string;
    fallbackCik?: string;
    fallbackFormType?: string;
    ticker?: string | null;
    xmlFilename?: string;
}

/**
 * Parses an official SEC EDGAR Form D / D/A `primary_doc.xml` document into a validated,
 * Zero-Personal-PII structured record.
 */
export function parseFormDXml(xmlContent: string, ctx: FormDXmlContext): FormDFiling {
    const parsed = xmlParser.parse(xmlContent) as { edgarSubmission?: Record<string, unknown> };
    const root = parsed.edgarSubmission;
    if (!root || typeof root !== 'object') {
        throw new Error(`Invalid Form D XML for accession ${ctx.accessionNumber}: missing <edgarSubmission>`);
    }

    const primaryIssuer = (root.primaryIssuer ?? {}) as Record<string, unknown>;
    const issuerAddress = (primaryIssuer.issuerAddress ?? {}) as Record<string, unknown>;
    const offeringData = (root.offeringData ?? {}) as Record<string, unknown>;
    const industryGroup = (offeringData.industryGroup ?? {}) as Record<string, unknown>;
    const issuerSize = (offeringData.issuerSize ?? {}) as Record<string, unknown>;
    const exemptionsObj = (offeringData.federalExemptionsExclusions ?? {}) as Record<string, unknown>;
    const typeOfFiling = (offeringData.typeOfFiling ?? {}) as Record<string, unknown>;
    const dateOfFirstSale = (typeOfFiling.dateOfFirstSale ?? {}) as Record<string, unknown>;
    const securities = (offeringData.typesOfSecuritiesOffered ?? {}) as Record<string, unknown>;
    const salesAmounts = (offeringData.offeringSalesAmounts ?? {}) as Record<string, unknown>;
    const investors = (offeringData.investors ?? {}) as Record<string, unknown>;

    const rawCik = asNonEmptyString(primaryIssuer.cik) ?? ctx.fallbackCik;
    if (!rawCik) {
        throw new Error(`Missing CIK in Form D XML for accession ${ctx.accessionNumber}`);
    }
    const cik = normalizeCik(rawCik);

    const issuerName = asNonEmptyString(primaryIssuer.entityName);
    if (!issuerName) {
        throw new Error(`Missing entityName in Form D XML for accession ${ctx.accessionNumber}`);
    }

    const rawExemptions = Array.isArray(exemptionsObj.item)
        ? exemptionsObj.item
        : exemptionsObj.item
          ? [exemptionsObj.item]
          : [];
    const federalExemptions = rawExemptions
        .map((e) => asNonEmptyString(e))
        .filter((e): e is string => Boolean(e));

    const formType = asNonEmptyString(root.submissionType) ?? ctx.fallbackFormType ?? 'D';
    const xmlFilename = ctx.xmlFilename ?? 'primary_doc.xml';

    // Notice: issuerAddress.street1, street2, zipCode, and primaryIssuer.issuerPhoneNumber are
    // intentionally NEVER extracted to enforce strict Zero Personal PII compliance.
    const record: FormDFiling = {
        mode: 'form_d',
        formType,
        issuerName,
        cik,
        ticker: ctx.ticker ?? null,
        entityType: asNonEmptyString(primaryIssuer.entityType),
        yearOfIncorporation: parseYearOfIncorporation(
            primaryIssuer.yearOfInc as Record<string, unknown> | undefined,
        ),
        jurisdictionOfInc: asNonEmptyString(primaryIssuer.jurisdictionOfInc),
        issuerCity: asNonEmptyString(issuerAddress.city),
        issuerState: asNonEmptyString(issuerAddress.stateOrCountry),
        industryGroupType: asNonEmptyString(industryGroup.industryGroupType),
        revenueRange:
            asNonEmptyString(issuerSize.revenueRange) ??
            asNonEmptyString(issuerSize.aggregateNetAssetValueRange),
        totalOfferingAmount: parseOfferingAmount(salesAmounts.totalOfferingAmount),
        totalAmountSold: asNullableNumber(salesAmounts.totalAmountSold),
        totalRemaining: asNullableNumber(salesAmounts.totalRemaining),
        minimumInvestmentAccepted: asNullableNumber(offeringData.minimumInvestmentAccepted),
        isEquity: asBoolean(securities.isEquityType),
        isDebt: asBoolean(securities.isDebtType),
        isPooledInvestmentFund: asBoolean(securities.isPooledInvestmentFundType),
        federalExemptions,
        dateOfFirstSale: asNonEmptyString(dateOfFirstSale.value),
        hasNonAccreditedInvestors: asNullableBoolean(investors.hasNonAccreditedInvestors),
        totalNumberAlreadyInvested: asNullableNumber(investors.totalNumberAlreadyInvested),
        relatedPersons: parseRelatedPersonsNonPii(root.relatedPersonsList),
        filingDate: ctx.filingDate,
        accessionNumber: ctx.accessionNumber,
        secFilingUrl: buildSecIndexUrl(cik, ctx.accessionNumber),
        xmlUrl: buildFormDXmlUrl(cik, ctx.accessionNumber, xmlFilename),
        extractedAt: new Date().toISOString(),
    };

    return FormDFilingSchema.parse(record);
}

export interface FetchFormDOptions {
    startDate: string;
    endDate: string;
    keyword?: string;
    states: string[];
    maxResults: number;
}

export async function fetchFormDFundings(
    client: SecHttpClient,
    tickerResolver: TickerResolver,
    options: FetchFormDOptions,
): Promise<FormDFiling[]> {
    const stateSet = new Set(options.states.map((s) => s.toUpperCase()));
    const fetchSize = Math.min(Math.max(options.maxResults * (stateSet.size > 0 ? 3 : 2), 25), 100);

    const params = new URLSearchParams({
        forms: 'D,D/A',
        dateRange: 'custom',
        startdt: options.startDate,
        enddt: options.endDate,
        from: '0',
        size: String(fetchSize),
    });

    if (options.keyword) {
        params.set('q', options.keyword);
    }

    const searchUrl = `${EFTS_SEARCH_URL}?${params.toString()}`;
    const response = await client.fetchJson<EftsSearchResponse>(searchUrl);
    const hits = response.hits?.hits ?? [];

    const results: FormDFiling[] = [];
    const seenAccessions = new Set<string>();

    for (const hit of hits) {
        if (results.length >= options.maxResults) {
            break;
        }
        const src = hit._source;
        const accessionNumber = src.adsh?.trim();
        const rawCik = src.ciks?.[0];
        if (!accessionNumber || !rawCik || seenAccessions.has(accessionNumber)) {
            continue;
        }

        if (stateSet.size > 0) {
            const hitStates = [...(src.biz_states ?? []), ...(src.inc_states ?? [])].map((s) =>
                s.toUpperCase(),
            );
            if (hitStates.length > 0 && !hitStates.some((s) => stateSet.has(s))) {
                continue;
            }
        }

        seenAccessions.add(accessionNumber);

        const cik = normalizeCik(rawCik);
        const xmlFilename = hit._id.includes(':') ? hit._id.split(':')[1] : 'primary_doc.xml';
        const xmlUrl = buildFormDXmlUrl(cik, accessionNumber, xmlFilename || 'primary_doc.xml');

        try {
            const xmlText = await client.fetchText(xmlUrl, 'application/xml, text/xml');
            const ticker = await tickerResolver.lookupTickerByCik(cik);
            const record = parseFormDXml(xmlText, {
                filingDate: src.file_date ?? options.endDate,
                accessionNumber,
                fallbackCik: cik,
                fallbackFormType: src.form ?? 'D',
                ticker,
                xmlFilename: xmlFilename || 'primary_doc.xml',
            });

            if (stateSet.size > 0) {
                const stateMatch =
                    (record.issuerState && stateSet.has(record.issuerState.toUpperCase())) ||
                    (src.biz_states ?? []).some((s) => stateSet.has(s.toUpperCase()));
                if (!stateMatch) {
                    continue;
                }
            }

            results.push(record);
        } catch {
            // Skip individual malformed or unavailable XML without failing the entire batch
        }
    }

    return results;
}
