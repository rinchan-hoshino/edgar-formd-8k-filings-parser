import { z } from 'zod';

export const IntelligenceModeSchema = z.enum(['form_d', 'form_8k', 'company_filings']);
export type IntelligenceMode = z.infer<typeof IntelligenceModeSchema>;

const IsoDateSchema = z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format');

export const ActorInputSchema = z.object({
    modes: z.array(IntelligenceModeSchema).min(1).default(['form_d']),
    tickersOrCiks: z.array(z.string().trim().min(1)).default([]),
    keyword: z
        .string()
        .trim()
        .transform((v) => (v.length > 0 ? v : undefined))
        .optional(),
    states: z
        .array(z.string().trim().min(2).max(2))
        .default([])
        .transform((arr) => arr.map((s) => s.toUpperCase())),
    formTypes: z
        .array(z.string().trim().min(1))
        .default(['10-K', '10-Q', '8-K'])
        .transform((arr) => arr.map((f) => f.toUpperCase())),
    itemCodes: z.array(z.string().trim().min(1)).default([]),
    daysBack: z.number().int().min(1).max(365).default(14),
    startDate: IsoDateSchema.optional(),
    endDate: IsoDateSchema.optional(),
    maxResults: z.number().int().min(1).max(500).default(20),
    includeDocumentExcerpt: z.boolean().default(false),
    maxExcerptChars: z.number().int().min(200).max(10000).default(2000),
    userAgent: z
        .string()
        .trim()
        .transform((v) => (v.length > 0 ? v : undefined))
        .optional(),
    failOnEmpty: z.boolean().default(false),
});

export type ActorInput = z.infer<typeof ActorInputSchema>;

/**
 * Default zero-config input used when the Actor is launched with empty/null input
 * so new users immediately get 20 recent technology startup Form D fundings.
 */
export const ZERO_CONFIG_DEFAULT_INPUT = {
    modes: ['form_d'] as IntelligenceMode[],
    keyword: 'technology',
    daysBack: 14,
    maxResults: 20,
};

export function parseActorInput(rawInput: unknown): ActorInput {
    if (
        rawInput === null ||
        rawInput === undefined ||
        (typeof rawInput === 'object' && !Array.isArray(rawInput) && Object.keys(rawInput).length === 0)
    ) {
        return ActorInputSchema.parse(ZERO_CONFIG_DEFAULT_INPUT);
    }
    return ActorInputSchema.parse(rawInput);
}

export function resolveDateWindow(
    input: Pick<ActorInput, 'daysBack' | 'startDate' | 'endDate'>,
    now: Date = new Date(),
): { startDate: string; endDate: string } {
    const end = input.endDate ?? formatUtcDate(now);
    if (input.startDate) {
        return { startDate: input.startDate, endDate: end };
    }
    const endDateObj = new Date(`${end}T00:00:00Z`);
    const startDateObj = new Date(endDateObj.getTime() - input.daysBack * 86_400_000);
    return {
        startDate: formatUtcDate(startDateObj),
        endDate: end,
    };
}

export function formatUtcDate(date: Date): string {
    return date.toISOString().slice(0, 10);
}

/**
 * Strictly non-PII related person record for Form D filings.
 * Residential street addresses, zip codes, and personal phone numbers are NEVER included.
 */
export const RelatedPersonSchema = z.object({
    name: z.string().min(1),
    roles: z.array(z.string()),
    clarification: z.string().nullable(),
});
export type RelatedPerson = z.infer<typeof RelatedPersonSchema>;

export const FormDFilingSchema = z.object({
    mode: z.literal('form_d'),
    formType: z.string().min(1),
    issuerName: z.string().min(1),
    cik: z.string().regex(/^\d{10}$/),
    ticker: z.string().nullable(),
    entityType: z.string().nullable(),
    yearOfIncorporation: z.string().nullable(),
    jurisdictionOfInc: z.string().nullable(),
    issuerCity: z.string().nullable(),
    issuerState: z.string().nullable(),
    industryGroupType: z.string().nullable(),
    revenueRange: z.string().nullable(),
    totalOfferingAmount: z.union([z.number(), z.literal('Indefinite'), z.null()]),
    totalAmountSold: z.number().nullable(),
    totalRemaining: z.number().nullable(),
    minimumInvestmentAccepted: z.number().nullable(),
    isEquity: z.boolean(),
    isDebt: z.boolean(),
    isPooledInvestmentFund: z.boolean(),
    federalExemptions: z.array(z.string()),
    dateOfFirstSale: z.string().nullable(),
    hasNonAccreditedInvestors: z.boolean().nullable(),
    totalNumberAlreadyInvested: z.number().nullable(),
    relatedPersons: z.array(RelatedPersonSchema),
    filingDate: z.string().min(1),
    accessionNumber: z.string().min(1),
    secFilingUrl: z.string().url(),
    xmlUrl: z.string().url(),
    extractedAt: z.string().datetime(),
});
export type FormDFiling = z.infer<typeof FormDFilingSchema>;

export const Form8KFilingSchema = z.object({
    mode: z.literal('form_8k'),
    formType: z.string().min(1),
    issuerName: z.string().min(1),
    cik: z.string().regex(/^\d{10}$/),
    ticker: z.string().nullable(),
    sic: z.string().nullable(),
    sicDescription: z.string().nullable(),
    issuerState: z.string().nullable(),
    filingDate: z.string().min(1),
    reportDate: z.string().nullable(),
    accessionNumber: z.string().min(1),
    items: z.array(z.string()),
    itemLabels: z.array(z.string()),
    primaryDocDescription: z.string().nullable(),
    documentExcerpt: z.string().nullable(),
    secFilingUrl: z.string().url(),
    secIndexUrl: z.string().url(),
    extractedAt: z.string().datetime(),
});
export type Form8KFiling = z.infer<typeof Form8KFilingSchema>;

export const CompanyFilingSchema = z.object({
    mode: z.literal('company_filings'),
    formType: z.string().min(1),
    issuerName: z.string().min(1),
    cik: z.string().regex(/^\d{10}$/),
    ticker: z.string().nullable(),
    sic: z.string().nullable(),
    sicDescription: z.string().nullable(),
    exchanges: z.array(z.string()),
    filingDate: z.string().min(1),
    reportDate: z.string().nullable(),
    accessionNumber: z.string().min(1),
    primaryDocument: z.string().nullable(),
    primaryDocDescription: z.string().nullable(),
    items: z.array(z.string()),
    itemLabels: z.array(z.string()),
    secFilingUrl: z.string().url(),
    secIndexUrl: z.string().url(),
    extractedAt: z.string().datetime(),
});
export type CompanyFiling = z.infer<typeof CompanyFilingSchema>;

export type FilingRecord = FormDFiling | Form8KFiling | CompanyFiling;

export interface ModeSummary {
    mode: IntelligenceMode;
    status: 'ok' | 'empty' | 'error';
    count: number;
    error: string | null;
}

export interface RunSummary {
    startedAt: string;
    finishedAt: string;
    durationMs: number;
    dateWindow: { startDate: string; endDate: string };
    modes: ModeSummary[];
    totalFilingsPushed: number;
    httpStats: {
        totalRequests: number;
        retriedRequests: number;
        failedRequests: number;
    };
    billing: {
        eventName: string;
        charged: boolean;
        count: number;
        note: string | null;
    };
}
