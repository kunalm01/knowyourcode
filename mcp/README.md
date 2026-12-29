# knowyourcode MCP server

Lets your coding agent ask what is risky before it edits. Python 3.10+, no packages to install.

Tools: `must_know`, `weak_spots`, `impact`.

```bash
claude mcp add knowyourcode --env KYC_API=https://your-api.onrender.com -- python3 /path/to/knowyourcode/mcp/server.py
```

It only reads public-repo analyses. A first-time analysis counts against the server's daily limit.
