# Alpha Vantage MCP Server (Cloudflare Workers + Streamable HTTP)

專為 Cloudflare Workers 無伺服器環境打造的 Alpha Vantage MCP 伺服器，支援 **Streamable HTTP** 協定，可直接掛載至 Gemini 連接器。

## 專案結構

- `src/index.ts`：MCP Streamable HTTP 主程式（包含報價、歷史股價、公司概況、EPS 盈餘、損益表、RSI、SMA、新聞情緒 8 項工具）
- `wrangler.jsonc`：Cloudflare Workers 部署設定檔
- `package.json`：相依套件與部署指令
- `tsconfig.json`：TypeScript 編譯設定

## 部署步驟

1. **連接 GitHub 自動部署（Cloudflare Dashboard）**：
   - 登入 Cloudflare Dashboard → **Workers & Pages** → **Create** → 匯入此 GitHub 倉庫。
   - **Build command** 留空（或填 `npm run typecheck`），**Deploy command** 填 `npx wrangler deploy`。
2. **設定 API 金鑰（Secret）**：
   - 在 Cloudflare Worker 專案的 **Settings → Variables and Secrets** 中新增 Secret：
     - Variable name: `ALPHAVANTAGE_API_KEY`
     - Value: 填入您的 Alpha Vantage API Key
3. **掛載至 Gemini 連接器**：
   - 傳輸協定選擇 **Streamable HTTP**
   - 網址填入：`https://alpha-vantage-mcp.<您的子網域>.workers.dev/mcp`
