# knowyourcode: spec and build plan

Working name. Date: 29 December 2026. Status: approved; build in progress.

**Free rule:** free to run and free to use. Every part must work on a free plan with no billing card.

Background research: `../../reports/Codebase understanding app research.md`.

## 1. Why

AI writes much of the code, and its owner often can't say how it works. The app takes a public GitHub link and, with no other input, shows the few parts that matter most, what can go wrong there, how to improve them, and a map that links every claim to real lines.

**User:** a developer who owns, inherited or is joining a repo they don't understand.

**Success test (the only one for v1):** after ten minutes on a result, the user can say what the app does, follow one request through it, and name three places they would be nervous to change.

**Effort budget for the user:** paste a link, press one button. Everything else is reading and clicking.

## 2. Scope

**In v1:** public GitHub repos; Python and TypeScript/JavaScript; must-know cards; clickable map; request walkthrough; weak spots with fixes; "copy as prompt"; optional questions; example results that open instantly.

**Own key (in v1):** a user may add their own AI key (Gemini, Anthropic or OpenAI). Their browser then calls the provider directly to write the explanations and questions. The key is never sent to our server, is kept in memory unless the user ticks "remember on this device", and can be removed with one click. A Content-Security-Policy limits the page to our API, GitHub raw files and the three providers. Results written with a user's key stay in that browser and are never stored on the server.

**Not in v1. Do not build these:** login or accounts; private repos; user GitHub tokens; drawing exercises; forced or scored quizzes; streaks; chat box; pull request review; IDE plugin; team features; other languages; AI-authorship detection; public or indexed share pages.

## 3. What the user sees

1. **Start:** URL box, one button, three example results.
2. **Progress:** live steps (fetching, parsing, ranking, explaining) with counts.
3. **Overview:** what the app does, stack, entry points, and 5 to 10 must-know cards in order.
4. **Card:** what this part does; what breaks if you change it; why it ranked here (plain reasons); suggested fix with "copy as prompt"; highlighted code; "who uses this?" list.
5. **Country:** folders drawn as territories and files as towns (capital, ports, vaults), with roads shown on hover; unexplored land stays hatched.

**Structure:** files stacked by what they rely on; pressing a block shows everything that rests on it.
6. **Walkthrough:** one or two requests traced step by step, route to database.
A **Write a fix prompt** button on each weak spot asks the model for a detailed prompt for the user's coding agent. It runs only on click, uses the user's key if set and the free one otherwise, and is cached. The template prompt needs no AI. One button writes a single prompt for all weak spots. Any AI button, or Analyse, starts a shared 10-second wait that survives a refresh (stored by the server, and by the browser for own-key calls).

7. **Weak spots:** grouped list of findings, each with file, line, reason and fix. Secrets and vulnerable dependencies are the exception (section 5): count, type and advice only.
8. **Side quest:** "Test me" on a card. 3 questions, "I don't know" allowed, answer and source lines always shown, "this question is wrong" button, "got it" mark on the map.

## 4. Architecture

| Part | Choice | Why and limit |
|---|---|---|
| Front end | React, TypeScript, Vite; React Flow (MIT) for the map. Static hosting on Cloudflare Pages | Examples are static JSON in the build, so they open even when the API is asleep |
| API and worker | Python 3.12, FastAPI, one process with an in-process job queue. Docker on Render free | 512 MB RAM, 0.1 CPU, sleeps after 15 idle minutes, about 1 minute to wake. Free background workers don't exist |
| Database | Neon Postgres free | Jobs, results keyed by repo and commit, question feedback |
| Live updates | Server-sent events, with polling as fallback | |
| Parsing | tree-sitter with the official Python, TypeScript and JavaScript grammars | Never executes repo code |
| Model | Gemini Flash-Lite behind a one-file provider interface | Free limits are reported as 15 requests/minute and 500/day, unverified |
| Dependency advisories | OSV API | |

Hugging Face Spaces was ruled out: creating a Docker Space now needs a paid plan. Google Cloud Run is ruled out because it needs a billing card. If Render is too slow, lower the caps.

### Pipeline

1. Validate the URL (`https://github.com/{owner}/{repo}` only) and resolve the default branch to a commit SHA.
2. Confirm the repo is still public (also before serving any cached result; delete the result if not), then return the cached result if that SHA was analysed by the current pipeline version.
3. Download the tarball for the SHA; extract only allowed source and manifest files.
4. Parse into a graph: files, symbols, imports, routes, data models. `tsconfig.json`, `package.json` and `pyproject.toml` are read as data (never executed) so that path aliases such as `@/` resolve.
5. Compute findings and ranking. No model involved.
6. Ask the model to name components and write cards, using only line-numbered excerpts chosen by step 5.
7. Verify every citation in code; run a second model pass that checks each claim against its lines; drop or label what fails.
8. Store the result, not the source. The browser reads code from GitHub at the same SHA.

### Data

- `jobs(id, repo, sha, pipeline_version, status, step, counts, error, heartbeat_at, created_at)`, unique on repo, SHA and pipeline version while active. On startup and on poll, a running job with a heartbeat older than 60 seconds is marked failed and can be retried.
- `usage(day, model_calls, analyses_by_ip_hash)`
- `results(repo, sha, pipeline_version, graph, findings, cards, walkthroughs, created_at)`
- `questions(id, repo, sha, card_id, body, created_at)` and `question_flags(question_id, created_at)`
- "Got it" marks live in browser storage, keyed by repo and card.

### API

- `POST /analyses {url}` returns a job id or a cached result id
- `GET /analyses/{id}` and `GET /analyses/{id}/events`
- `GET /results/{owner}/{repo}/{sha}`
- `POST /results/{owner}/{repo}/{sha}/cards/{card_id}/questions`
- `POST /questions/{id}/flag`
- Questions are generated once per card and then cached.
- The owner can delete any result with an admin key; the README says how to ask for removal.

### GitHub access

The API uses a server-side, read-only GitHub token (no private-repo scope), because unauthenticated calls are limited to 60 an hour and hosts share IPs. The browser reads code from `raw.githubusercontent.com` at the SHA, not the REST API.

### Ranking, grouping and tracing (starting values, tuned at the Phase 2 gate)

- **File score** = 0.35 x PageRank on the import graph + 0.20 x complexity (sum of branch nodes) + 0.25 x role (1 if it holds a route, data model, auth or payment code) + 0.10 x untested (no test file imports it) + 0.10 x churn. PageRank and complexity are scaled 0 to 1 within the repo.
- **Churn** counts commits per file over the last 30 commits, only when the repo has at least 50. Otherwise its weight is dropped.
- **Cards:** files are grouped by directory; a group over 8 files is split by subdirectory, and a single file scoring in the top 3 gets its own card. A card's score is its best file's score. Show the top 5 to 10.
- **Map components:** top-level source directories; more than 20 are merged into "other".
- **Walkthrough:** start at a route handler and follow imported symbols it calls, at most 5 hops. A hop matched by name only is labelled "inferred". Prefer the 2 routes that reach a data model.
- Every card shows its reasons in words.

## 5. Rules that apply to every phase

- Never install, import or run anything from an analysed repo, including its config files.
- Repo text is untrusted input to the model. The model gets no tools and no secrets. Its output is rendered as escaped text.
- Caps: 25 MB download, 100 MB extracted, 500 source files, 200 KB per file, 5 minutes per job, 1 job at a time, queue of 10, 3 new analyses per IP per day, 25 per day in total, 15 model calls per analysis, 10 question generations and 20 flags per IP per day.
- One global daily model-call counter in the database covers analyses and questions, set below the real quota. The client IP is taken from the host's trusted proxy header, confirmed in Phase 0.
- Reject archive entries with absolute paths, `..` or links.
- Never read `.env*`, key or credential files. Redact high-entropy strings from every excerpt before it reaches the model.
- Possible secrets and vulnerable dependencies are shown to anyone who pastes the repo, so results show only a count, the type and advice on how to check. No file, line or value is stored or shown.
- "Copy as prompt" is built from a fixed template filled with structured finding fields, never free model text.
- Every factual claim carries `path`, `start`, `end` at the SHA. Anything without a valid citation is labelled "inferred".
- Result pages are `noindex` and labelled "unofficial, AI-generated".
- Keys come from environment variables. None in the repo or the front end.
- Personal project rules: commit with the noreply identity only, publish only with the owner's publish script, and include nothing from any employer.

## 6. Build phases

Each phase ends runnable, tested and committed. If a phase fails its checks, roll back to the last commit.

### Phase 0: skeleton, deployed
Front end with the Start screen; API with `/health`; database connection; CI running tests.
- Done when: the hosted page shows the API's health within 90 seconds of a cold start.

### Phase 0.5: does it say anything useful?
A throwaway local script: rank files by imports and roles for 2 repos, ask the model for 5 cards each.
- **Gate:** the owner reads the 10 cards and says they are correct enough and worth reading. If not, rethink before building more. Both repos are named before this phase starts (public, Python or TypeScript, at least 30 source files).

### Phase 1: fetch and parse
URL to file graph, with jobs and live progress.
- Done when: FastAPI, Express and Next.js fixtures (with an `@/` alias) match hand-written, committed JSON of files and import edges exactly.
- Done when: hostile fixtures (path traversal, symlink, oversized file) are rejected.
- Done when: a 300-file repo finishes parsing in under 120 seconds inside a container limited to 512 MB and 0.1 CPU. If not, lower the caps before going on.
- DO NOT CHANGE: the deployed skeleton and its health check.

### Phase 2: routes, models, findings, ranking
Express, Next.js, FastAPI routes; Prisma and SQLAlchemy models; import cycles, hotspots, files with no test, possible secrets, vulnerable dependencies.
- Done when: fixtures with planted problems report all of them with correct lines; secrets and vulnerable dependencies report correct counts and types only.
- **Gate:** a command prints the top 10 with reasons; the owner reads it for the two named repos (about 10 minutes). Go on only if it includes the places they would have picked.
- DO NOT CHANGE: graph format from Phase 1, except by adding fields.

### Phase 3: must-know cards
Model explanations with verification, shown on Overview and Card screens with highlighted code.
- Done when: at least 80% of factual claims carry a valid citation rather than "inferred".
- Done when: 100% of shown citations point to existing files and line ranges at the SHA.
- Done when: in a hand check of 30 claims across 3 repos, at least 27 are correct and none is badly wrong.
- Done when: an analysis uses 15 model calls or fewer, and a quota error shows the ranked cards without prose instead of failing.
- DO NOT CHANGE: ranking order; the model explains it, never reorders it.

### Phase 4: map and walkthrough
- Done when: every box and arrow comes from the parsed graph; no view shows more than 20 boxes; any file is reachable in 3 clicks; one request traces from route to data model on both fixtures.
- Done when: usable at 375 px width and with the keyboard.
- DO NOT CHANGE: card content and API shapes.

### Phase 5: side quest
- Done when: questions are made only after "Test me"; each shows its answer and lines; "I don't know" and "this is wrong" work; "got it" survives a reload.
- DO NOT CHANGE: the main screens must work identically if question generation fails.

### Phase 6: launch
Three pre-built examples, rate limits, error states, README with screenshots, phone and desktop click-through.
- Done when: an example opens in under 2 seconds with the API asleep; every limit in section 5 has a test; five outside developers have tried it, and at least four of them can, after ten minutes, say what the app does, follow one request and name three risky places.

## 7. What the owner needs to do

- Create free accounts for Render, Neon, Cloudflare and a Gemini API key, plus a read-only GitHub token, and type the keys into the hosts' settings.
- Name two public repos for the gates.
- The Phase 0.5 and Phase 2 gates and the Phase 3 hand check.
- Run the publish script.

## 8. Risks and open points

| Risk | Plan |
|---|---|
| 0.1 CPU is too slow | Measured in Phase 1; lower the caps |
| Model quota is small or changes | Cache by SHA, daily cap, cards still useful without prose, swappable provider |
| Confident wrong explanations | Citation checks, second pass, "inferred" labels, hand check |
| Fresh AI-built repos have little history | Rank by structure and size |
| "Why not ask my coding agent?" | The ranked list you didn't know to ask for, and the record of what you've covered |
| Gemini free tier may use submitted content | Public repos only, stated on the Start screen |

To verify at build time: current model ids and quotas in AI Studio, host limits, GitHub rate limits, and library versions.

## 9. After v1 (all free)

1. **What changed** since the last visit, re-explaining only changed cards, and a map that greys out understood parts whose code changed. Card ids are stable across commits (hash of the card's directory or file) to make this possible.
2. **What if I change this file**, a data map and request replay, all from the parser.
3. **MCP server** so a coding agent can read saved findings.
4. More languages; a parser-only pull request briefing run by GitHub Actions.
5. Private repos only as a local command using a model on the user's computer.
