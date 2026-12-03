# nih-reporter-biomedical-grants-mcp

Live NIH RePORTER v2 biomedical grants, project lookups, institutional funding, and principal investigator records over Model Context Protocol (MCP). Biotech analysts, academic grant offices, and life sciences teams can query federal biomedical funding with zero API keys and zero sign-up. It works right away.

## Hosted endpoint

Point any Streamable HTTP MCP client at the free hosted Cloudflare Worker endpoint.

```text
https://nih-reporter-biomedical-grants-mcp.lipmichal.workers.dev/mcp
```

## Available tools

| Tool | Purpose |
| --- | --- |
| `search_nih_grants` | Search NIH biomedical research grants by keyword, fiscal years, activity codes, and active status |
| `get_grant_by_project_num` | Fetch full grant metadata, award amount, dates, and abstract for a specific NIH project number |
| `search_grants_by_organization` | Find NIH awards granted to a specific university, hospital, or research institute |
| `search_grants_by_pi` | Look up NIH biomedical grants by Principal Investigator first, last, or full name |
| `get_recent_fiscal_year_grants` | Browse top-funded NIH grants for a fiscal year filtered by state, institute, or minimum award amount |

## Client configuration

Add the remote URL to Claude Desktop, Cursor, or VS Code MCP settings.

```json
{
  "mcpServers": {
    "nih-reporter-biomedical-grants": {
      "url": "https://nih-reporter-biomedical-grants-mcp.lipmichal.workers.dev/mcp"
    }
  }
}
```

## Run locally over stdio

You can also run the server locally on Node 20 or newer over stdio.

```bash
npm install
npm run build
npm start
```

## Compliance and reliability

Every upstream request queries `api.reporter.nih.gov/v2/projects/search` with a polite `User-Agent` header (`mcpstamp-nih-reporter/1.0 (hello@mcpstamp.com)`) and automatic retry on transient network or 5xx errors. Cloudflare edge caching applies only to HTTP 2xx responses, so upstream faults don't linger in cache. All five tools declare read-only, non-destructive, idempotent, open-world annotations, and the Worker negotiates protocol version `2026-07-28` down to the SDK version cleanly.

## More MCP Servers and Readiness Check

This server belongs to the public MCP directory maintained by MCPStamp and Zovo.

- [Free live-data MCP directory](https://www.mcpstamp.com/free-servers/) with hosted keyless endpoints and client setup guides.
- [Free MCP readiness checker](https://www.mcpstamp.com/check/) to score any MCP server for Claude, ChatGPT, and registry submission.
- [MCP Readiness Audit ($490)](https://www.mcpstamp.com/services/#audit) for teams shipping a production server who want a hands-on security, schema, and store review.
- [Zovo Pro MCP Bundle ($39 one-time)](https://mcp.zovo.one/buy/bundle?src=gh.nih-reporter-biomedical-grants-mcp) with hosted commercial servers and priority endpoints.
