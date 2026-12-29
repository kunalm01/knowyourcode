# knowyourcode

**AI wrote your code. Do you know it?** Paste a public GitHub link and see the few parts that matter, what breaks if you change them, and where they are.

**[knowyourcode.pages.dev](https://knowyourcode.pages.dev)** · [![CI](https://github.com/kunalm01/knowyourcode/actions/workflows/ci.yml/badge.svg)](https://github.com/kunalm01/knowyourcode/actions/workflows/ci.yml)

![The start page](docs/screenshots/start.jpg)

## Architecture

```mermaid
flowchart TB
    U([You]) --> W["<b>Web app</b><br/>React, TypeScript<br/><i>Cloudflare Pages</i>"]
    W -- "repo link" --> API

    subgraph API["<b>API</b> · FastAPI on Render"]
        direction LR
        F["1. Fetch<br/>never run"] --> P["2. Parse<br/>tree-sitter"] --> R["3. Rank and<br/>find weak spots"] --> E["4. Explain"] --> V["5. Check every<br/>cited line"]
    end

    F <-. "code" .-> GH[(GitHub)]
    E <-. "numbered excerpts" .-> AI[Gemini]
    V --> DB[("Postgres<br/><i>Neon</i>")]
    DB -- "saved result" --> W
```

**The one design decision that matters:** the structure comes from parsing the code, and the model only explains what the parser found. It cannot invent a file or a box on the map. A claim whose cited lines don't support it is labelled *inferred*. Without a model, the ranking, map and weak spots still work.

## What it shows

**Must-know cards.** The parts that matter most, what each does and what breaks if you change it, with the exact lines.

![A card explaining serializer.py](docs/screenshots/ai-overview.jpg)

**A country.** Folders are territories, files are towns, and roads show what connects to what.

![The code drawn as a map](docs/screenshots/country.jpg)

**What a change would reach.** Press a block and everything resting on it lights up.

![Files stacked by what they rely on](docs/screenshots/structure.jpg)

**An atlas to keep.** A picture of the map, with what you've covered marked.

![A downloadable poster of the map](docs/screenshots/atlas.jpg)

Also: a request walkthrough, weak spots with a fix prompt for your coding agent, what changed since the last analysis, optional questions, and an [MCP server](mcp/README.md) for agents.

## Safe to point at a repo

- Code is read in memory, never installed or run.
- Repository text is treated as untrusted input; the model has no tools or secrets.
- Possible secrets are only counted, never shown.
- Your own AI key goes from your browser to the provider and never reaches the server.

## Limits

Public Python, TypeScript and JavaScript repos, up to 500 source files. Free hosting means 3 new analyses a day per visitor, 25 in total, and about a minute to wake after a quiet spell. Impact is worked out from imports, so other kinds of calls are not seen.

## Run it

```bash
backend/scripts/serve.sh
```

```bash
cd web && npm install && npm run dev
```

No keys needed. `GEMINI_API_KEY` adds written explanations and `GITHUB_TOKEN` raises GitHub's limits.

<details>
<summary>Tests and hosting your own</summary>

Tests: `cd backend && uv run pytest -q` and `cd web && npm test -- --run`.

1. Create a Neon database.
2. On Render, create a Blueprint from this repo and set `DATABASE_URL`, `GEMINI_API_KEY`, `GITHUB_TOKEN` and `ALLOWED_ORIGINS` (your web address, no trailing slash).
3. On Cloudflare Pages use root `web`, build command `npm run build`, output `dist`, and set `VITE_API_URL` to the Render address.

Rate limits use the last `X-Forwarded-For` entry (`TRUSTED_PROXY_HOPS=1`); raise it if one visitor's wait blocks another. Delete a saved result with `DELETE /results/{owner}/{repo}` and the `X-Admin-Key` header.

</details>
