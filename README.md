# Alpha Vantage MCP Server (Cloudflare Workers + Streamable HTTP + OAuth 2.1)

支援標準 **MCP OAuth 2.1 自動探索（RFC 9728 / RFC 8414 / RFC 7591 Dynamic Client Registration）** 與 **Streamable HTTP** 協定的 Alpha Vantage MCP 伺服器，專為 Gemini 自訂連接器設計。

## 新增 OAuth 端點說明

- `/.well-known/oauth-protected-resource`：宣告受保護資源與授權伺服器位置
- `/.well-known/oauth-authorization-server`：OAuth 2.1 中繼資料探索端點
- `/oauth/register`：支援 Gemini 動態註冊 Client ID
- `/oauth/authorize`：標準 OAuth 授權導向端點
- `/oauth/token`：換發 Bearer Access Token 端點
- `/mcp`：Streamable HTTP 主端點（未帶 Token 時回傳標準 `401` 與 `WWW-Authenticate` 標頭觸發 Gemini 自動完成 OAuth 驗證）
