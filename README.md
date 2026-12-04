# Alpha Vantage MCP Server (Cloudflare Workers + Streamable HTTP)

支援 Streamable HTTP 協定（預設免 OAuth 跳轉直連模式，並相容 OAuth 2.1 `?auth=oauth` 模式）的 Alpha Vantage MCP 伺服器。

- 預設直連端點（推薦，與 PyPortfolioOpt / TWSEMCPServer 相同）：`https://alpha-vantage-mcp.b8801122.workers.dev/mcp`
- OAuth 2.1 模式端點：`https://alpha-vantage-mcp.b8801122.workers.dev/mcp?auth=oauth`
