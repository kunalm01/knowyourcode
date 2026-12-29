# API and result format (contract between backend/ and web/)

Base URL: `VITE_API_URL`, default `http://127.0.0.1:8000`. JSON everywhere. Errors: `{"detail": "readable message"}`.

| Call | Response |
|---|---|
| `GET /health` | `{"ok": true, "ai": true}` (`ai` = the server has its own free model key) |
| `POST /analyses` `{"url": "https://github.com/o/r"}` | `{"job_id": "..."}` or `{"cached": {"owner","repo","sha"}}` |
| `GET /analyses/{job_id}` | Job |
| `GET /analyses/{job_id}/events` | SSE; each `data:` line is a Job; ends after done/failed |
| `GET /results/{owner}/{repo}/{sha}` | Result |
| `POST /results/{owner}/{repo}/{sha}/cards/{card_id}/questions` | `{"questions": [Question]}`; 503 if the server has no AI |
| `POST /results/{owner}/{repo}/{sha}/findings/{finding_id}/prompt` | `{"prompt": "...", "source": "ai"\|"template"}`; made only on request, then cached |
| `POST /results/{owner}/{repo}/{sha}/prompt` | one prompt for all weak spots, `{"prompt","source"}` |
| `GET /results/{owner}/{repo}/{sha}/changes` | `{"previous": {"sha","created_at"}\|null, "changed": [card ids], "added": [card ids], "new_findings": [ids], "fixed": [titles]}` against the newest earlier analysis |
| `GET /cooldown` | `{"seconds": n}` left before the next costly button. Starting an analysis and new AI requests answer 429 with `Retry-After` during it |
| `POST /questions/{id}/flag` | 204 |

```ts
type Job = { id: string; status: "queued"|"running"|"done"|"failed";
  step: "queued"|"fetch"|"parse"|"rank"|"explain"|"done"; counts: Record<string, number>;
  error: string|null; result: {owner: string; repo: string; sha: string}|null };

type Citation = { path: string; start: number; end: number; note: string; verified: boolean }; // 1-based, inclusive
type Result = {
  repo: { owner: string; name: string; sha: string; default_branch: string; url: string };
  created_at: string; pipeline_version: number;
  summary: { text: string; source: "ai"|"parser"; languages: Record<string, number>; // language -> file count
             stack: string[]; entry_points: string[]; files: number; lines: number };
  cards: Card[];                       // already ranked; never reorder
  map: { components: {id: string; label: string; files: string[]}[];   // at most 20
         edges: {from: string; to: string; count: number}[] };         // component ids, "from imports to"
  files: { path: string; language: string; lines: number; score: number; is_test: boolean;
           imports: string[]; imported_by: string[];
           symbols: {name: string; kind: "function"|"class"; line: number; end: number}[] }[];
  routes: { method: string; path: string; file: string; line: number; end: number; handler: string; framework: string }[];
  models: { name: string; file: string; line: number; end: number; orm: string }[];
  walkthroughs: { title: string; steps: {label: string; path: string; start: number; end: number; inferred: boolean}[] }[];
  findings: Finding[];
  ai: { used: boolean; model: string|null; notice: string|null };   // notice e.g. "Daily AI limit reached"
};
type Card = { id: string; title: string; paths: string[]; score: number /* 0..1 */; reasons: string[];
  what: string; breaks: string; improve: string|null; source: "ai"|"parser";
  citations: Citation[]; used_by: string[]; finding_ids: string[]; copy_prompt: string|null; hash: string /* of the card's files */ };
type Finding = { id: string; type: "mistake"|"cycle"|"hotspot"|"untested"|"secret"|"vulnerable_dependency";
  severity: "high"|"medium"|"low"; title: string; detail: string; fix: string;
  paths: string[];          // empty for secret and vulnerable_dependency (never shown)
  line: number|null; count: number; copy_prompt: string };
type Question = { id: string; question: string; answer: string; citations: Citation[] };
```

A claim with no verified citation is shown labelled "inferred".

Code is read by the browser from `https://raw.githubusercontent.com/{owner}/{repo}/{sha}/{path}`.

Examples (open with no API): `web/public/examples/index.json` = `[{"owner","repo","sha","file","blurb"}]`, and each `file` is a Result in the same folder. The backend script writes these.
