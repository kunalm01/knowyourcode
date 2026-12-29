<div align="center">

# knowyourcode

**AI wrote your code. Do you know it?**

Paste a public GitHub link and get the few parts that matter, what breaks if you change them, and where they are.

[![CI](https://github.com/kunalm01/knowyourcode/actions/workflows/ci.yml/badge.svg)](https://github.com/kunalm01/knowyourcode/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/python-3.12-3776AB?logo=python&logoColor=white)
![React](https://img.shields.io/badge/React-TypeScript-61DAFB?logo=react&logoColor=black)
![Hosting](https://img.shields.io/badge/hosting-free%20tiers-12705f)

### [Try it live →](https://knowyourcode.pages.dev)

<a href="https://knowyourcode.pages.dev"><img src="docs/screenshots/start.jpg" alt="The start page: a contour map behind the question 'AI wrote it. Do you know it?' and a box for a GitHub link" width="100%"></a>

</div>

The server is on a free plan and sleeps when idle, so the first analysis after a quiet spell takes about a minute to start. The three examples open at once.

## Why

Code now gets written faster than it gets read. A wiki of thirty generated pages is one more thing nobody reads. knowyourcode answers a narrower question: **what do I need to know before I change this?**

## What you get

### Must-know cards, with the lines to prove it
The five to ten parts that matter most, ranked from the code's structure. Each says what it does, what breaks if you change it, why it ranked there, and links to the exact lines.

<img src="docs/screenshots/ai-overview.jpg" alt="A card for serializer.py explaining what it does and what breaks if you change it" width="100%">

### Your code as a country
Folders are territories and files are towns. The capital is the file most others rely on, ports take web requests and vaults hold data. Point at a town to see its roads, or take the guided tour. Land stays hatched until you know it.

<img src="docs/screenshots/country.jpg" alt="A map with one region per folder and roads from a selected file to the files it connects with" width="100%">

### Pull a block and see what shakes
Files are stacked on what they rely on. Press one to see everything that could feel the change.

<img src="docs/screenshots/structure.jpg" alt="Files drawn as stacked blocks, with typing.py pulled out and the blocks resting on it highlighted" width="100%">

### And the rest
- **Walkthrough:** follow a web request from its route towards the data.
- **Weak spots:** common mistakes, circular imports, hard-to-change files, missing tests, and counts of possible secrets and vulnerable packages. Each comes with a prompt for your coding agent.
- **What changed:** analyse again after a push to see which must-know parts moved.
- **Side quest:** three questions about any part, only if you ask. Never scored.
- **Atlas:** a picture of your country to download, with stamps for what you've covered.

<table>
<tr>
<td width="50%"><img src="docs/screenshots/atlas.jpg" alt="A downloadable poster of the code as a country"></td>
<td width="50%"><img src="docs/screenshots/start-dark.jpg" alt="The start page in the dark theme"></td>
</tr>
</table>

## How it works

```mermaid
flowchart LR
    B[Browser<br/>React on Cloudflare Pages] -->|GitHub link| A[API<br/>FastAPI on Render]
    A -->|download, never run| G[(GitHub)]
    A --> P[Parse with tree-sitter<br/>rank and find weak spots]
    P -->|numbered excerpts| M[Gemini]
    M -->|explanations| V[Check every citation]
    V --> D[(Postgres on Neon)]
    B -.->|your own key, direct| AI[Gemini, Claude or OpenAI]
    B -->|read the cited lines| G
```

The structure comes from parsing the code, so the model cannot invent a file or a box on the map. It only explains what the parser found. Each cited range is checked to exist, a second pass asks whether it supports the claim, and anything unsupported is labelled **inferred**. Without a model, or when the free quota runs out, you still get the ranking, the map and the weak spots.

## Safety

- Repository code is read into memory, **never installed or run**.
- Repository text is treated as untrusted: the model gets no tools or secrets, and its output is shown as plain text.
- Possible secrets are reported as a count. No file, line or value is shown, and recognised keys are removed before anything reaches a model.
- Your own AI key goes from your browser straight to the provider. It never reaches this server.
- Public repositories only. Result pages are marked unofficial and AI-generated.

No tool is free of mistakes. Treat the explanations as a guide and read the cited lines.

## Limits

Python, TypeScript and JavaScript. Up to 500 source files and a 25 MB download. To stay free: 3 new analyses a day per visitor and 25 in total. Repositories already analysed open without using the quota. "Could be affected" is based on imports, so calls made in other ways are not seen.

## Built with

| Part | Tools |
|---|---|
| Web | React, TypeScript, Vite, a WebGL2 shader for the terrain, SVG maps |
| API | Python, FastAPI, tree-sitter, a background worker, server-sent events |
| Data | Postgres (SQLite locally) |
| Hosting | Cloudflare Pages, Render, Neon |

## Run it locally

```bash
backend/scripts/serve.sh
```

```bash
cd web && npm install && npm run dev
```

It works without any keys, using the parser alone. Optional environment variables for the server: `GEMINI_API_KEY` for written explanations and `GITHUB_TOKEN` (read-only) for higher GitHub limits.

### Tests

```bash
cd backend && uv run pytest -q
```

```bash
cd web && npm test -- --run
```

## Use it from your coding agent

An [MCP server](mcp/README.md) lets your agent ask what is risky before it edits.

## Deploy your own, for free

1. **Database:** create a Neon project and copy its connection string.
2. **API:** on Render, create a Blueprint from this repo and set `DATABASE_URL`, `GEMINI_API_KEY`, `GITHUB_TOKEN` and `ALLOWED_ORIGINS` (your web address, no trailing slash).
3. **Web:** on Cloudflare Pages, set root `web`, build command `npm run build`, output `dist`, and `VITE_API_URL` to your Render address.

Rate limits use the last `X-Forwarded-For` entry (`TRUSTED_PROXY_HOPS=1`). If one visitor's wait blocks another on your host, raise it. Serve the web app from its own address so a remembered key is not shared with other sites.

## Removing a result

Open an issue naming the repository. The service owner can delete it with `DELETE /results/{owner}/{repo}` and the `X-Admin-Key` header. Results for repositories made private are deleted when next requested.
