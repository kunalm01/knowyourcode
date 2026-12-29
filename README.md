# knowyourcode

AI wrote your code. Do you know it? Paste a public Python or TypeScript/JavaScript repository and get the few parts that matter most, what can go wrong there, a clickable map, and questions only if you ask for them.

The structure comes from parsing the code. Repo code is never installed or run. A model, if configured, only explains what the parser found, and its citations are checked.

## Run it locally

```bash
backend/scripts/serve.sh
```

```bash
cd web && npm install && npm run dev
```

Optional settings for the server, as environment variables: `GEMINI_API_KEY` (free written explanations), `GITHUB_TOKEN` (read-only; higher limits and change history). Without them the app still works from the parser.

You can also add your own Gemini, Anthropic or OpenAI key in the app. It goes from your browser straight to the provider and never to this server.

A coding agent can use the results too: see [mcp/README.md](mcp/README.md).

## Deploy for free

1. **Database:** create a Neon project and copy its connection string.
2. **API:** on Render, create a Blueprint from this repo (`render.yaml`) and set `DATABASE_URL`, `GEMINI_API_KEY`, `GITHUB_TOKEN` and `ALLOWED_ORIGINS` (the front end's address).
3. **Web:** on Cloudflare Pages, root `web`, build command `npm run build`, output `dist`, variable `VITE_API_URL` = the Render address.

**After deploying, check the visitor address.** Rate limits use the last `X-Forwarded-For` entry (`TRUSTED_PROXY_HOPS=1`). Open the site from two different networks; if one is told to wait because of the other, raise the number.

Host the web app on its own address (such as `*.pages.dev`), not a shared `github.io` origin, so a remembered key cannot be read by other sites of yours.

## Tests

```bash
cd backend && uv run pytest -q
```

## Removing a result

Open an issue naming the repository. The owner of this service can delete it with `DELETE /results/{owner}/{repo}` and the `X-Admin-Key` header. Results of repositories made private are deleted automatically when next requested.
