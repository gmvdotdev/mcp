# GMV MCP Server Bridge & Client Config Kit

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://github.com/gmvdotdev/mcp/blob/main/LICENSE)
[![Official MCP Registry](https://img.shields.io/badge/MCP_Registry-dev.gmv%2Fgmv--mcp-111827.svg)](https://registry.modelcontextprotocol.io/v0.1/servers/dev.gmv%2Fgmv-mcp/versions/latest)
[![GMV MCP on Glama](https://glama.ai/mcp/connectors/dev.gmv.mcp/gmv-mcp/badges/score.svg)](https://glama.ai/mcp/connectors/dev.gmv.mcp/gmv-mcp)
[![mcptry Score](https://img.shields.io/badge/mcptry-Verified_Remote_MCP-10B981.svg)](https://mcptry.com/servers/dev.gmv/gmv-mcp)
[![Node.js >= 20](https://img.shields.io/badge/Node.js-%3E%3D20-339933.svg)](https://nodejs.org/)

Official open-source **MCP server bridge (`stdio` ↔ Streamable HTTP)**, registry manifest (`server.json`), and copy-ready client configuration kit for **[GMV (`https://mcp.gmv.dev`)](https://gmv.dev/mcp)** — giving AI coding assistants and agent workflows direct, read-only access to **370+ verified e-commerce AI tools, Agent Skills, checked pricing tiers, structured alternatives, and store MCP servers** across Shopify, WooCommerce, Amazon, Etsy, and TikTok Shop.

- **Free & zero authentication** — no API key, no OAuth flow, no account required.
- **Strictly read-only** — all 5 tools declare `readOnlyHint: true`, `destructiveHint: false`, `idempotentHint: true`, and `openWorldHint: false`.
- **Two connection modes** — connect directly to **`https://mcp.gmv.dev`** (Streamable HTTP), or run the zero-dependency **`bin/gmv-mcp.mjs`** bridge for `stdio`-only MCP clients.

[GMV MCP Docs](https://gmv.dev/mcp) · [Open Agent Skills](https://gmv.dev/skills) · [Skills Repo](https://github.com/gmvdotdev/skills) · [Free Tools](https://gmv.dev/free-tools) · [Research Reports](https://gmv.dev/reports)

---

## Quickstart

### Option 1: Remote Streamable HTTP (recommended)

Point any Streamable HTTP-capable MCP client directly at:

```text
https://mcp.gmv.dev
```

Verify the hosted endpoint with `curl`:

```bash
curl -sS https://mcp.gmv.dev/health
```

### Option 2: Local `stdio` bridge (zero dependencies, Node.js >= 20)

For MCP hosts that only support local `stdio` commands, clone this repository and run `bin/gmv-mcp.mjs`:

```bash
git clone https://github.com/gmvdotdev/mcp.git gmv-mcp
cd gmv-mcp

# Check upstream endpoint reachability
node bin/gmv-mcp.mjs --health

# Quick JSON-RPC smoke test over stdio
printf '{"jsonrpc":"2.0","id":1,"method":"initialize","params":{"protocolVersion":"2025-03-26","capabilities":{},"clientInfo":{"name":"smoke","version":"1.0.0"}}}\n{"jsonrpc":"2.0","method":"notifications/initialized"}\n{"jsonrpc":"2.0","id":2,"method":"tools/list","params":{}}\n' | node bin/gmv-mcp.mjs
```

Optionally link the `gmv-mcp` binary globally:

```bash
npm link
gmv-mcp --version
```

#### Bridge CLI flags & environment variables

| Option / Env Var | Default | Description |
| --- | --- | --- |
| `--health` | — | Runs a `GET /health` check against the upstream endpoint and prints JSON status |
| `--version`, `-v` | — | Prints the installed `gmv-mcp` version |
| `--help`, `-h` | — | Prints CLI usage and environment variable reference |
| `GMV_MCP_URL` | `https://mcp.gmv.dev` | Upstream Streamable HTTP endpoint (`https://` required; embedded credentials rejected) |
| `GMV_MCP_TIMEOUT_MS` | `15000` | Per-request timeout in milliseconds (`1000`–`120000`, enforced via `AbortSignal.timeout`) |

---

## Client Configurations

### Claude Code

Add directly from your terminal (remote Streamable HTTP):

```bash
claude mcp add --transport http --scope user gmv https://mcp.gmv.dev
```

Or add to a project `.mcp.json`:

```json
{
  "mcpServers": {
    "gmv": {
      "type": "http",
      "url": "https://mcp.gmv.dev"
    }
  }
}
```

### Cursor

Add to `.cursor/mcp.json` (project) or `~/.cursor/mcp.json` (global):

```json
{
  "mcpServers": {
    "gmv": {
      "url": "https://mcp.gmv.dev"
    }
  }
}
```

### Codex CLI

Add via CLI or `~/.codex/config.toml`:

```bash
codex mcp add gmv --url https://mcp.gmv.dev
```

```toml
[mcp_servers.gmv]
url = "https://mcp.gmv.dev"
```

### VS Code

Add to `.vscode/mcp.json`:

```json
{
  "servers": {
    "gmv": {
      "type": "http",
      "url": "https://mcp.gmv.dev"
    }
  }
}
```

### Windsurf

Add to `~/.codeium/windsurf/mcp_config.json`:

```json
{
  "mcpServers": {
    "gmv": {
      "serverUrl": "https://mcp.gmv.dev"
    }
  }
}
```

### Claude Desktop

Add as a remote custom connector using **`https://mcp.gmv.dev`**, or configure the local `stdio` bridge in `claude_desktop_config.json` (replace `/path/to/gmv-mcp` with your cloned path):

```json
{
  "mcpServers": {
    "gmv": {
      "command": "node",
      "args": ["/path/to/gmv-mcp/bin/gmv-mcp.mjs"]
    }
  }
}
```

> **Tip:** The same `command` / `args` `stdio` block works in any MCP client that does not yet support native Streamable HTTP.

---

## Available Tools (5 Read-Only)

All tools return structured, citation-backed facts directly from the GMV directory.

| Tool | Description | Parameters | Example Prompt |
| --- | --- | --- | --- |
| **`search_tools`** | Search verified e-commerce tools and merchant tasks by natural-language description, colloquial phrasing, task slug, store platforms, tool type, and pricing. | `query` *(string, required)*, `task` *(string)*, `platforms` *(string[])*, `match` *(`"any"` \| `"all"`)*, `type` *(`"app"` \| `"web"` \| `"skill"` \| `"workflow"` \| `"extension"` \| `"api"` \| `"agent"` \| `"mcp"`)*, `price` *(`"free"` \| `"free_plan"` \| `"free_trial"`)*, `limit` *(1–25, default 10)* | *"Find free-plan Shopify tools for order tracking and 'where is my order' tickets."* |
| **`get_tool`** | Retrieve verified facts for a single e-commerce tool or Agent Skill, including pricing tiers, price history, platform evidence URLs, store access permissions, agent readiness, compatibility matrix, and disclosure. | `slug` *(string, required — e.g. `"aftership-tracking"`, `"klaviyo"`, `"sales-profit-health-audit"`)* | *"Pull verified pricing tiers, store permissions, and evidence URLs for `klaviyo`."* |
| **`get_alternatives`** | Compare verified alternatives to a specific e-commerce tool with structured pricing differences, free plan availability, platform overlap, editorial notes, and verification dates. | `slug` *(string, required — e.g. `"loop-returns"`, `"klaviyo"`)*, `platforms` *(string[])*, `match` *(`"any"` \| `"all"`)*, `chip` *(`"free_plan"` \| `"cheaper"` \| `"any_store"`)* | *"Compare cheaper verified alternatives to `loop-returns` for a Shopify store."* |
| **`list_tasks`** | List e-commerce operating tasks in GMV with real verified tool counts, optionally filtered by domain. | `domain` *(optional: `"orders"`, `"marketing"`, `"storefront"`, `"conversion"`, `"content"`, `"data"`, `"sourcing"`, `"customers"`)* | *"List all e-commerce tasks in the `orders` domain and how many verified tools each has."* |
| **`get_task`** | Retrieve a task buying guide including the *"Before you choose"* evaluation checklist, tools built specifically for that task, secondary tools that also handle it, and related tasks. | `slug` *(string, required — e.g. `"order-tracking-page"`, `"returns-and-exchanges"`, `"profit-tracking"`)*, `platforms` *(string[])*, `match` *(`"any"` \| `"all"`)* | *"Give me the evaluation checklist and top Shopify tools for `returns-and-exchanges`."* |

Supported `platforms` values include `shopify`, `amazon`, `etsy`, `tiktok-shop`, and `woocommerce`.

---

## Inspect & Quality Scores

Explore, verify, and test GMV MCP online before adding it to your assistant:

- **Glama Connector Listing (TDQS Grade A):** [glama.ai/mcp/connectors/dev.gmv.mcp/gmv-mcp](https://glama.ai/mcp/connectors/dev.gmv.mcp/gmv-mcp) — browse the server's tool definitions, check its ownership verification and **TDQS Grade A** quality score, and test the server live in your browser using [Glama MCP Inspector](https://glama.ai/mcp/inspector).
- **mcptry Health & Tool Evaluation:** [mcptry.com/servers/dev.gmv/gmv-mcp](https://mcptry.com/servers/dev.gmv/gmv-mcp) — inspect automated remote connectivity checks, health score, and interactive tool listing.
- **Official MCP Registry:** `dev.gmv/gmv-mcp` ([latest manifest JSON](https://registry.modelcontextprotocol.io/v0.1/servers/dev.gmv%2Fgmv-mcp/versions/latest)).

---

## Security & Privacy

- **Zero runtime dependencies** — `bin/gmv-mcp.mjs` uses only built-in Node.js modules (`node:fs`, `node:readline`, global `fetch`, `AbortSignal.timeout`).
- **HTTPS-only transport** — refuses `http://` or credential-bearing `GMV_MCP_URL` values.
- **Read-only catalog data** — never mutates store state, never requests merchant OAuth scopes, and handles `202`/`204` notifications, JSON responses, and SSE (`text/event-stream`) streams cleanly without logging to `stdout`.

---

## Explore More from GMV

- **[gmv.dev/mcp](https://gmv.dev/mcp)** — Interactive MCP setup guide and live directory documentation
- **[gmv.dev/skills](https://gmv.dev/skills)** — Visual gallery of 28 MIT-licensed e-commerce Agent Skills
- **[github.com/gmvdotdev/skills](https://github.com/gmvdotdev/skills)** — Open-source Agent Skills repository (`npx skills add gmvdotdev/skills`)
- **[gmv.dev/free-tools](https://gmv.dev/free-tools)** — Free browser-based calculators and utilities for e-commerce operators
- **[gmv.dev/reports](https://gmv.dev/reports)** — Original benchmark reports and e-commerce tool pricing research

---

## License

[MIT](LICENSE) © 2026 GMV / gmv.dev
