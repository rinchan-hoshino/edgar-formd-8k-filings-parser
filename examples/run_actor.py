import json, os, urllib.request

req = urllib.request.Request(
    "https://api.apify.com/v2/acts/rinchan-hoshino~edgar-formd-8k-filings-parser/run-sync-get-dataset-items",
    data=json.dumps({
        "modes": ["form_d", "company_filings"],
        "tickersOrCiks": ["NVDA"],
        "keyword": "technology",
        "formTypes": ["10-K", "10-Q", "8-K"],
        "daysBack": 30,
        "maxResults": 10,
        "failOnEmpty": True,
    }).encode(),
    headers={"Authorization": f"Bearer {os.environ['APIFY_TOKEN']}", "Content-Type": "application/json"},
)
with urllib.request.urlopen(req, timeout=120) as res:
    print(json.dumps(json.loads(res.read()), indent=2))
