#!/usr/bin/env bash
set -euo pipefail
: "${APIFY_TOKEN:?Set APIFY_TOKEN in your environment}"

curl -sS -X POST \
  "https://api.apify.com/v2/acts/rinchan-hoshino~edgar-formd-8k-filings-parser/run-sync-get-dataset-items" \
  -H "Authorization: Bearer ${APIFY_TOKEN}" \
  -H "Content-Type: application/json" \
  -d '{"modes":["form_d","company_filings"],"tickersOrCiks":["NVDA"],"keyword":"technology","formTypes":["10-K","10-Q","8-K"],"daysBack":30,"maxResults":10,"failOnEmpty":true}'
