const res = await fetch(
  "https://api.apify.com/v2/acts/rinchan-hoshino~edgar-formd-8k-filings-parser/run-sync-get-dataset-items",
  {
    method: "POST",
    headers: {
      Authorization: `Bearer ${process.env.APIFY_TOKEN}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      modes: ["form_d", "company_filings"],
      tickersOrCiks: ["NVDA"],
      keyword: "technology",
      formTypes: ["10-K", "10-Q", "8-K"],
      daysBack: 30,
      maxResults: 10,
      failOnEmpty: true,
    }),
  },
);
if (!res.ok) throw new Error(`HTTP ${res.status}: ${await res.text()}`);
console.log(JSON.stringify(await res.json(), null, 2));
