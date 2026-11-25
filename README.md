# SEC EDGAR Filings Intelligence (`Form D`, `8-K`, `10-K/10-Q`)

Extract structured, analysis-ready corporate disclosures directly from official U.S. SEC EDGAR JSON and XML APIs—with zero browser overhead, zero proxy cost, and built-in Fair Access rate limiting.

Designed for **VC fundraising radars**, **B2B sales trigger pipelines**, **quantitative research**, and **AI Agents / MCP workflows**.

## What This Actor Extracts

### 1. Startup & Private Fundings (`form_d`)
Monitors newly filed SEC **Form D** and **Form D/A** private placement notices and parses each filing's official `primary_doc.xml` into clean JSON:
- **Issuer profile**: `issuerName`, `cik`, `entityType`, `yearOfIncorporation`, `jurisdictionOfInc`, `issuerCity`, `issuerState`, `industryGroupType`, `revenueRange`
- **Capital raised**: `totalOfferingAmount`, `totalAmountSold`, `totalRemaining`, `minimumInvestmentAccepted`, `dateOfFirstSale`, `totalNumberAlreadyInvested`
- **Security types & exemptions**: `isEquity`, `isDebt`, `isPooledInvestmentFund`, `federalExemptions`
- **Leadership (Zero Personal PII)**: `relatedPersons` with public executive/director `name`, `roles` (`Executive Officer`, `Director`, `Promoter`), and `clarification`—residential street addresses, zip codes, and personal phone numbers are strictly stripped.

### 2. Corporate Material Events (`form_8k`)
Tracks real-time **Form 8-K** disclosures by ticker/CIK list or full-market keyword search:
- Automatically decodes SEC Item codes into human- and LLM-readable labels (e.g., `Item 1.01: Entry into a Material Definitive Agreement`, `Item 2.01: Completion of Acquisition or Disposition of Assets`, `Item 5.02: Departure of Directors or Certain Officers...`, `Item 1.05: Material Cybersecurity Incidents`).
- Optional `includeDocumentExcerpt: true` fetches the primary 8-K HTML and outputs a clean plain-text summary excerpt ready for downstream LLM pipelines.

### 3. Company Filings Lookup (`company_filings`)
Resolves any U.S. stock ticker (e.g., `NVDA`, `AAPL`) or CIK via SEC's official `company_tickers.json` and extracts structured filing metadata + direct SEC EDGAR document links for **`10-K`, `10-Q`, `8-K`, `S-1`, `DEF 14A`, `Form 4`**, or any other SEC form type.

## Quick Start (Zero-Config)

Click **Start** with default settings to immediately extract the latest **20 technology startup Form D fundings** from the past 14 days.

### Example Input — Combined VC & Public Company Intelligence

```json
{
  "modes": ["form_d", "form_8k", "company_filings"],
  "tickersOrCiks": ["NVDA", "AAPL"],
  "keyword": "technology",
  "formTypes": ["10-K", "10-Q", "8-K"],
  "daysBack": 30,
  "maxResults": 30,
  "includeDocumentExcerpt": true
}
```

### Example Output — Form D Funding Record

```json
{
  "mode": "form_d",
  "formType": "D",
  "issuerName": "CoverX AI, Inc.",
  "cik": "0002131424",
  "ticker": null,
  "entityType": "Corporation",
  "yearOfIncorporation": "2025",
  "jurisdictionOfInc": "DELAWARE",
  "issuerCity": "SAN FRANCISCO",
  "issuerState": "CA",
  "industryGroupType": "Other Technology",
  "revenueRange": "Decline to Disclose",
  "totalOfferingAmount": 12000000,
  "totalAmountSold": 8500000,
  "totalRemaining": 3500000,
  "minimumInvestmentAccepted": 50000,
  "isEquity": true,
  "isDebt": false,
  "isPooledInvestmentFund": false,
  "federalExemptions": ["06b"],
  "dateOfFirstSale": "2026-11-10",
  "hasNonAccreditedInvestors": false,
  "totalNumberAlreadyInvested": 9,
  "relatedPersons": [
    {
      "name": "Jane Doe",
      "roles": ["Executive Officer", "Director"],
      "clarification": "CEO"
    }
  ],
  "filingDate": "2026-11-24",
  "accessionNumber": "0002131424-26-000002",
  "secFilingUrl": "https://www.sec.gov/Archives/edgar/data/2131424/000213142426000002/0002131424-26-000002-index.htm",
  "xmlUrl": "https://www.sec.gov/Archives/edgar/data/2131424/000213142426000002/primary_doc.xml",
  "extractedAt": "2026-11-25T12:15:00.000Z"
}
```

### Example Output — 8-K Material Event Record

```json
{
  "mode": "form_8k",
  "formType": "8-K",
  "issuerName": "NVIDIA CORP",
  "cik": "0001045810",
  "ticker": "NVDA",
  "sic": "3674",
  "sicDescription": "Semiconductors & Related Devices",
  "issuerState": "CA",
  "filingDate": "2026-11-18",
  "reportDate": "2026-11-18",
  "accessionNumber": "0001045810-26-000123",
  "items": ["2.02", "9.01"],
  "itemLabels": [
    "Item 2.02: Results of Operations and Financial Condition",
    "Item 9.01: Financial Statements and Exhibits"
  ],
  "primaryDocDescription": "8-K",
  "documentExcerpt": "UNITED STATES SECURITIES AND EXCHANGE COMMISSION...",
  "secFilingUrl": "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000123/nvda-20261118.htm",
  "secIndexUrl": "https://www.sec.gov/Archives/edgar/data/1045810/000104581026000123/0001045810-26-000123-index.htm",
  "extractedAt": "2026-11-25T12:15:00.000Z"
}
```

## AI Agent & MCP Integration

This Actor returns strongly typed, flat JSON records ideal for **Apify MCP Server**, LangChain, CrewAI, and autonomous investment/sales agents:
- Use `form_d` with `keyword: "AI"` and `states: ["CA", "NY"]` to feed newly funded startups directly into CRM enrichment workflows.
- Use `form_8k` with `itemCodes: ["1.01", "2.01", "5.02"]` and `includeDocumentExcerpt: true` to alert analysts on M&A deals, material contracts, and C-suite executive changes.
- Use `company_filings` with `tickersOrCiks` to retrieve canonical `10-K`/`10-Q` URLs for financial RAG pipelines.

## SEC Fair Access & Compliance

- **Built-in Rate Limiting**: Strictly throttles requests to `<= 6 req/s` (well within SEC EDGAR's 10 req/s Fair Access ceiling) with automatic exponential backoff on HTTP `429`/`5xx`.
- **Custom User-Agent**: Ships with a compliant default `User-Agent` and allows specifying your own organization/contact email via the `userAgent` input field.
- **Zero Personal PII**: Extracts strictly public corporate disclosures; residential street addresses, zip codes, and personal phone numbers are excluded by design.
