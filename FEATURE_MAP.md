# Feature Map — `sec-edgar-filings-intelligence`

| Module | Responsibility | Key Exports |
| --- | --- | --- |
| `src/schema.ts` | Strict Zod input/output schemas, zero-config default input, UTC date window helper, RunSummary types | `ActorInputSchema`, `parseActorInput`, `resolveDateWindow`, `FormDFilingSchema`, `Form8KFilingSchema`, `CompanyFilingSchema` |
| `src/sec/rate-limiter.ts` | Token-bucket rate limiter (`<= 6 req/s`), compliant SEC `User-Agent`, `429`/`5xx` exponential backoff HTTP client | `TokenBucketRateLimiter`, `SecHttpClient`, `SecHttpError`, `DEFAULT_SEC_USER_AGENT` |
| `src/sec/tickers.ts` | 10-digit CIK normalization & cached `company_tickers.json` resolver | `normalizeCik`, `stripCikLeadingZeros`, `isCikLike`, `TickerResolver` |
| `src/sec/item-codes.ts` | Official SEC Form 8-K item code dictionary & human/LLM label mapper | `FORM_8K_ITEM_DESCRIPTIONS`, `normalize8KItemCode`, `map8KItemCode`, `map8KItems` |
| `src/sec/submissions.ts` | `data.sec.gov/submissions` fetcher, SEC Archives URL builders, HTML-to-plain-text excerpt cleaner | `fetchCompanySubmissions`, `buildSecFilingUrl`, `buildSecIndexUrl`, `buildFormDXmlUrl`, `htmlToCleanExcerpt` |
| `src/sec/form-d.ts` | EFTS Form D/D-A discovery & `primary_doc.xml` parser with strict Zero Personal PII enforcement | `parseFormDXml`, `fetchFormDFundings` |
| `src/sec/form-8k.ts` | Targeted (Ticker/CIK) and market-wide Form 8-K material events extractor with optional document excerpts | `fetchForm8KEvents` |
| `src/sec/company-filings.ts` | Multi-form (`10-K`, `10-Q`, `S-1`, `DEF 14A`, `4`, `8-K`) company filings lookup | `fetchCompanyFilings` |
| `src/billing.ts` | Apify PPE `Actor.charge({ eventName: 'filing-extracted' })` wrapper with graceful local fallback | `chargeFilingsExtracted`, `PPE_EVENT_NAME` |
| `src/main.ts` | Apify SDK v3 Actor entrypoint, multi-mode orchestration, dataset push, PPE charge, `RUN_SUMMARY` KV output | — |
