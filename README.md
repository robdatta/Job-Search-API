# Job Search API v3.0

A standalone Node.js API that aggregates real job listings from **7 major job boards**, similar in shape to JSearch and Adzuna.

| Source | Status | Method |
|--------|--------|--------|
| Dice | Most reliable | Public JSON API |
| LinkedIn | Works, throttles fast | Guest jobs HTML endpoint |
| SimplyHired | Usually works | HTML scrape |
| Monster | Usually works | `__NEXT_DATA__` JSON / HTML |
| ZipRecruiter | Works | JSON-LD / HTML |
| Glassdoor | Often blocked | `__NEXT_DATA__` JSON / HTML |
| Indeed | Often blocked | Mosaic embedded JSON / HTML |

> **About reliability:** Most of these boards actively defend against scraping (Cloudflare, PerimeterX, IP fingerprinting). This API has **graceful per-source failure** — if Indeed is blocked, you still get Dice + LinkedIn + the rest. Each response includes a `source_status` array so you can see exactly which providers worked. Caching (5-minute default) reduces hits on each board.

---

## Install

```bash
npm install
```

Requires **Node.js 18+**.

## Run

```bash
# Defaults: port 3000, no auth, 5-minute cache
npm start

# Or use a .env file
cp .env.example .env
# edit .env, then:
npm start
```

Open **http://localhost:3000** for the browser UI.

---

## Endpoints

| Method | Path | Description |
|--------|------|-------------|
| GET | `/v1/search` | Aggregated search across all (or selected) sources |
| GET | `/v1/search/:source` | Search a single source directly |
| GET | `/v1/sources` | List of supported job boards |
| GET | `/v1/schema` | Job object + query parameter schema |
| GET | `/health` | Server status, cache stats |
| POST | `/v1/cache/clear` | Wipe the in-memory cache |

### Query parameters

| Param | Type | Notes |
|-------|------|-------|
| `q` | string (**required**) | Keywords / job title |
| `location` | string | City, State, country, or `Remote` |
| `sources` | string | Comma-separated subset: `linkedin,indeed,glassdoor,dice,monster,simplyhired,ziprecruiter` |
| `remote` | boolean | `true` filters to remote-only |
| `results_per_source` | integer | Default `10`, max `50` |
| `dedupe` | boolean | `true` (default) collapses jobs that appear on multiple boards |

---

## Example requests

```bash
# Aggregate search across all 7 boards
curl "http://localhost:3000/v1/search?q=software+engineer&location=Remote"

# Subset of boards, more results per source
curl "http://localhost:3000/v1/search?q=data+scientist&sources=linkedin,dice,glassdoor&results_per_source=25"

# Single-source query — Dice has the most reliable feed
curl "http://localhost:3000/v1/search/dice?q=devops+engineer&location=New+York&limit=20"

# Remote-only product manager roles
curl "http://localhost:3000/v1/search?q=product+manager&remote=true"
```

## Example response shape

```json
{
  "status": "ok",
  "query": "software engineer",
  "location": "Remote",
  "sources_queried": ["linkedin", "indeed", "glassdoor", "dice", "monster", "simplyhired", "ziprecruiter"],
  "response_time_ms": 4823,
  "total_results": 47,
  "total_raw": 53,
  "duplicates_removed": 6,
  "source_status": [
    { "source": "dice", "label": "Dice", "status": "ok", "cached": false, "response_time_ms": 612, "job_count": 20 },
    { "source": "linkedin", "label": "LinkedIn", "status": "ok", "cached": false, "response_time_ms": 1840, "job_count": 10 },
    { "source": "indeed", "label": "Indeed", "status": "error", "cached": false, "response_time_ms": 2100, "job_count": 0, "error": "http_403" }
  ],
  "jobs": [
    {
      "id": "jb_di_a1b2c3d4e5",
      "source": "dice",
      "title": "Senior Software Engineer",
      "company": "Acme Corp",
      "location": "Remote",
      "employment_type": "full_time",
      "experience_level": "senior",
      "salary_min": 140000,
      "salary_max": 180000,
      "salary_currency": "USD",
      "salary_period": "YEAR",
      "posted_date": "2026-05-24T17:42:00.000Z",
      "apply_url": "https://www.dice.com/job-detail/...",
      "description_snippet": "We're looking for a senior engineer to build distributed systems...",
      "skills": [],
      "remote": true,
      "easy_apply": false,
      "company_rating": null,
      "sponsored": false
    }
  ]
}
```

---

## Authentication

By default, the API is open (no auth). To require an API key, set the `API_KEY` env var:

```bash
API_KEY=mysecret npm start
```

Then clients must send it:

```bash
curl -H "X-API-Key: mysecret" "http://localhost:3000/v1/search?q=engineer"
```

---

## Project layout

```
.
├── server.js                # Express server, routes
├── package.json
├── .env.example
├── Public/
│   └── index.html           # Browser UI
└── src/
    ├── aggregator.js        # Multi-source fan-out, dedupe, source status
    ├── providers/
    │   ├── index.js         # Provider registry
    │   ├── linkedin.js
    │   ├── indeed.js
    │   ├── glassdoor.js
    │   ├── dice.js
    │   ├── monster.js
    │   ├── simplyhired.js
    │   └── ziprecruiter.js
    └── utils/
        ├── http.js          # axios client w/ rotating User-Agents, optional proxy
        ├── normalize.js     # common Job schema, salary/date parsing, dedupe
        └── cache.js         # LRU cache (5-min TTL by default)
```

Adding a new source is just a new file in `src/providers/` that exports `{ id, label, homepage, search }` and registering it in `src/providers/index.js`.

---

## Improving reliability

Because direct scraping is fragile, consider these upgrades:

1. **Use a residential proxy.** Set `HTTP_PROXY=http://user:pass@host:port` in `.env`. This is the single biggest reliability win — datacenter IPs (AWS, GCP, your home cable modem) get blocked by Cloudflare's WAF first.
2. **Swap a provider for a real API.** If a board is permanently blocked, replace its `search()` with a call to JSearch, Adzuna, Reed, USAJobs, or the board's own partner API. The normalization layer doesn't care where jobs came from.
3. **Run behind a headless browser** (Playwright/Puppeteer) for the JS-heavy boards (Glassdoor, Indeed). Higher resource cost but much harder to block.
4. **Increase `CACHE_TTL_SECONDS`** to reduce hits per board.

---

## Legal note

These job boards' terms of service generally prohibit automated scraping. This code is provided for personal / educational use. For production deployments, use the boards' official APIs (LinkedIn Talent Solutions, Indeed Publisher, Glassdoor partner API) or a licensed aggregator like JSearch/Adzuna.
