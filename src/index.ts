import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

export interface Env {
  ALPHAVANTAGE_API_KEY?: string;
}

const AV_BASE_URL = "https://www.alphavantage.co/query";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, Mcp-Protocol-Version, Authorization",
  "Access-Control-Expose-Headers": "Mcp-Session-Id, WWW-Authenticate",
};

/**
 * 統一向 Alpha Vantage 發送查詢請求並處理速率限制訊息
 */
async function fetchAlphaVantage(
  params: Record<string, string | undefined>,
  apiKey: string
): Promise<string> {
  const url = new URL(AV_BASE_URL);
  url.searchParams.set("apikey", apiKey);

  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") {
      url.searchParams.set(key, value);
    }
  }

  const response = await fetch(url.toString(), {
    headers: {
      "User-Agent": "alpha-vantage-mcp-cloudflare/1.2",
    },
  });

  if (!response.ok) {
    throw new Error(`Alpha Vantage HTTP 錯誤: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as Record<string, unknown>;

  if (typeof data["Information"] === "string" || typeof data["Note"] === "string") {
    const notice = (data["Information"] || data["Note"]) as string;
    return JSON.stringify(
      {
        error: "RATE_LIMIT_OR_NOTICE",
        message: notice,
        hint: "Alpha Vantage 免費額度可能已達上限，請切換至 Livermore 或 FinMind 備援。",
      },
      null,
      2
    );
  }

  if (typeof data["Error Message"] === "string") {
    return JSON.stringify(
      {
        error: "INVALID_REQUEST",
        message: data["Error Message"],
      },
      null,
      2
    );
  }

  return JSON.stringify(data, null, 2);
}

/**
 * 建立並註冊所有 Alpha Vantage MCP 工具
 */
function createMcpServer(apiKey: string): McpServer {
  const server = new McpServer({
    name: "alpha-vantage-mcp",
    version: "1.2.0",
  });

  // 1. 即時/最新收盤報價 (GLOBAL_QUOTE)
  server.tool(
    "get_global_quote",
    "取得美股或 ETF 的最新報價、漲跌幅與成交量（例如 SCHG, BRK-B, IAUM, PLTR）",
    {
      symbol: z.string().describe("美股代碼，例如 SCHG、BRK-B、PLTR"),
    },
    async ({ symbol }) => {
      const text = await fetchAlphaVantage({ function: "GLOBAL_QUOTE", symbol }, apiKey);
      return { content: [{ type: "text", text }] };
    }
  );

  // 2. 日線歷史股價 (TIME_SERIES_DAILY)
  server.tool(
    "get_daily_prices",
    "取得美股或 ETF 的歷史每日開高低收與成交量（OHLCV）",
    {
      symbol: z.string().describe("美股代碼，例如 SCHG、BRK-B、IAUM、PLTR"),
      outputsize: z
        .enum(["compact", "full"])
        .optional()
        .default("compact")
        .describe("compact 回傳最近 100 筆交易日；full 回傳完整 20 年歷史資料"),
    },
    async ({ symbol, outputsize }) => {
      const text = await fetchAlphaVantage(
        { function: "TIME_SERIES_DAILY", symbol, outputsize },
        apiKey
      );
      return { content: [{ type: "text", text }] };
    }
  );

  // 3. 公司基本面與估值概況 (OVERVIEW)
  server.tool(
    "get_company_overview",
    "取得公司基本面資訊、市值、本益比（P/E）、股價淨值比（P/B）、EPS、殖利率與 52 週高低點",
    {
      symbol: z.string().describe("美股個股代碼，例如 PLTR、BRK-B、AAPL"),
    },
    async ({ symbol }) => {
      const text = await fetchAlphaVantage({ function: "OVERVIEW", symbol }, apiKey);
      return { content: [{ type: "text", text }] };
    }
  );

  // 4. 季度與年度盈餘報告 (EARNINGS)
  server.tool(
    "get_earnings",
    "取得公司歷年年度與季度實際 EPS、預估 EPS 及盈餘驚喜（Earnings Surprise）",
    {
      symbol: z.string().describe("美股個股代碼，例如 PLTR、BRK-B"),
    },
    async ({ symbol }) => {
      const text = await fetchAlphaVantage({ function: "EARNINGS", symbol }, apiKey);
      return { content: [{ type: "text", text }] };
    }
  );

  // 5. 損益表 (INCOME_STATEMENT)
  server.tool(
    "get_income_statement",
    "取得公司年度與季度損益表（營收、毛利、營業利益、淨利）",
    {
      symbol: z.string().describe("美股個股代碼，例如 PLTR"),
    },
    async ({ symbol }) => {
      const text = await fetchAlphaVantage({ function: "INCOME_STATEMENT", symbol }, apiKey);
      return { content: [{ type: "text", text }] };
    }
  );

  // 6. 技術指標：相對強弱指標 (RSI)
  server.tool(
    "get_rsi",
    "計算指定標的之 RSI 相對強弱技術指標",
    {
      symbol: z.string().describe("美股代碼，例如 SCHG、PLTR"),
      interval: z
        .enum(["daily", "weekly", "monthly"])
        .optional()
        .default("daily")
        .describe("K 線週期"),
      time_period: z
        .number()
        .int()
        .positive()
        .optional()
        .default(14)
        .describe("計算期數，預設為 14"),
      series_type: z
        .enum(["close", "open", "high", "low"])
        .optional()
        .default("close")
        .describe("計算價格基準，預設為 close"),
    },
    async ({ symbol, interval, time_period, series_type }) => {
      const text = await fetchAlphaVantage(
        {
          function: "RSI",
          symbol,
          interval,
          time_period: String(time_period),
          series_type,
        },
        apiKey
      );
      return { content: [{ type: "text", text }] };
    }
  );

  // 7. 技術指標：簡單移動平均線 (SMA)
  server.tool(
    "get_sma",
    "計算指定標的之簡單移動平均線（SMA，例如 20 日、50 日、200 日均線）",
    {
      symbol: z.string().describe("美股代碼，例如 SCHG、PLTR"),
      interval: z
        .enum(["daily", "weekly", "monthly"])
        .optional()
        .default("daily")
        .describe("K 線週期"),
      time_period: z
        .number()
        .int()
        .positive()
        .optional()
        .default(50)
        .describe("均線天數，例如 20、50、200"),
      series_type: z
        .enum(["close", "open", "high", "low"])
        .optional()
        .default("close")
        .describe("計算價格基準，預設為 close"),
    },
    async ({ symbol, interval, time_period, series_type }) => {
      const text = await fetchAlphaVantage(
        {
          function: "SMA",
          symbol,
          interval,
          time_period: String(time_period),
          series_type,
        },
        apiKey
      );
      return { content: [{ type: "text", text }] };
    }
  );

  // 8. 市場新聞與情緒分析 (NEWS_SENTIMENT)
  server.tool(
    "get_news_sentiment",
    "取得指定美股代碼的最新財經新聞與 AI 情緒評分",
    {
      tickers: z.string().describe("美股代碼，多檔可用逗號分隔，例如 PLTR 或 SCHG,BRK-B"),
      limit: z
        .number()
        .int()
        .min(1)
        .max(50)
        .optional()
        .default(10)
        .describe("回傳新聞則數上限，預設 10"),
    },
    async ({ tickers, limit }) => {
      const text = await fetchAlphaVantage(
        {
          function: "NEWS_SENTIMENT",
          tickers,
          limit: String(limit),
        },
        apiKey
      );
      return { content: [{ type: "text", text }] };
    }
  );

  return server;
}

function jsonResponse(body: unknown, status = 200, extraHeaders: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body, null, 2), {
    status,
    headers: {
      "Content-Type": "application/json",
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

function buildAuthServerMetadata(origin: string) {
  return {
    issuer: origin,
    authorization_endpoint: `${origin}/oauth/authorize`,
    token_endpoint: `${origin}/oauth/token`,
    registration_endpoint: `${origin}/oauth/register`,
    response_types_supported: ["code"],
    response_modes_supported: ["query"],
    grant_types_supported: ["authorization_code", "refresh_token"],
    token_endpoint_auth_methods_supported: ["none", "client_secret_post", "client_secret_basic"],
    code_challenge_methods_supported: ["S256", "plain"],
    scopes_supported: ["mcp:tools"],
    service_documentation: `${origin}/healthz`,
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const origin = url.origin;
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    // 處理所有路徑的 CORS 預檢請求
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // 1. 健康檢查與診斷端點（可用瀏覽器開啟確認是否已更新至 v1.2.0）
    if (pathname === "/healthz" || pathname === "/") {
      return jsonResponse({
        status: "ok",
        service: "alpha-vantage-mcp",
        version: "1.2.0",
        transport: "streamable-http",
        oauth: "rfc9728-rfc8414-rfc7591-enabled",
        has_api_key_secret: Boolean(env.ALPHAVANTAGE_API_KEY),
      });
    }

    // 2. OAuth 2.0 Protected Resource Metadata (RFC 9728 - 支援根路徑與 /mcp 後綴變體)
    if (
      pathname === "/.well-known/oauth-protected-resource" ||
      pathname === "/.well-known/oauth-protected-resource/mcp"
    ) {
      return jsonResponse({
        resource: `${origin}/mcp`,
        authorization_servers: [origin],
        bearer_methods_supported: ["header"],
        scopes_supported: ["mcp:tools"],
      });
    }

    // 3. OAuth 2.0 Authorization Server Metadata (RFC 8414) & OpenID Connect Discovery 變體
    if (
      pathname === "/.well-known/oauth-authorization-server" ||
      pathname === "/.well-known/oauth-authorization-server/mcp" ||
      pathname === "/.well-known/openid-configuration" ||
      pathname === "/mcp/.well-known/openid-configuration"
    ) {
      return jsonResponse(buildAuthServerMetadata(origin));
    }

    // 4. OAuth 2.0 Dynamic Client Registration (RFC 7591)
    if (pathname === "/oauth/register" && request.method === "POST") {
      let reqBody: Record<string, unknown> = {};
      try {
        reqBody = (await request.json()) as Record<string, unknown>;
      } catch {
        reqBody = {};
      }
      const clientId = `gemini-mcp-${crypto.randomUUID().slice(0, 8)}`;
      const clientSecret = `secret_${crypto.randomUUID().replace(/-/g, "")}`;
      return jsonResponse(
        {
          client_id: clientId,
          client_secret: clientSecret,
          client_id_issued_at: Math.floor(Date.now() / 1000),
          client_secret_expires_at: 0,
          redirect_uris: reqBody.redirect_uris || [],
          grant_types: ["authorization_code", "refresh_token"],
          response_types: ["code"],
          token_endpoint_auth_method:
            typeof reqBody.token_endpoint_auth_method === "string"
              ? reqBody.token_endpoint_auth_method
              : "none",
        },
        201
      );
    }

    // 5. OAuth 2.0 Authorization Endpoint (核發授權碼並帶 state/iss 導回 Gemini callback)
    if (pathname === "/oauth/authorize") {
      const redirectUri = url.searchParams.get("redirect_uri");
      const state = url.searchParams.get("state");

      if (!redirectUri) {
        return jsonResponse({ error: "invalid_request", error_description: "Missing redirect_uri" }, 400);
      }

      const callbackUrl = new URL(redirectUri);
      const authCode = `av_code_${crypto.randomUUID()}`;
      callbackUrl.searchParams.set("code", authCode);
      callbackUrl.searchParams.set("iss", origin);
      if (state) {
        callbackUrl.searchParams.set("state", state);
      }

      return Response.redirect(callbackUrl.toString(), 302);
    }

    // 6. OAuth 2.0 Token Endpoint (支援 application/x-www-form-urlencoded 與 JSON)
    if (pathname === "/oauth/token" && request.method === "POST") {
      const accessToken = `av_mcp_token_${crypto.randomUUID()}`;
      const refreshToken = `av_mcp_refresh_${crypto.randomUUID()}`;
      return jsonResponse({
        access_token: accessToken,
        token_type: "Bearer",
        expires_in: 86400 * 30,
        refresh_token: refreshToken,
        scope: "mcp:tools",
      });
    }

    // 7. MCP Streamable HTTP 主端點
    if (pathname === "/mcp") {
      const authHeader = request.headers.get("Authorization");
      const queryApiKey = url.searchParams.get("apikey");

      // 未帶任何憑證時：回傳標準 401 + WWW-Authenticate (含 resource_metadata 與 authorization_uri)
      if (!authHeader && !queryApiKey) {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            error: {
              code: -32001,
              message: "Unauthorized: OAuth Bearer token required.",
            },
            id: null,
          }),
          {
            status: 401,
            headers: {
              "Content-Type": "application/json",
              "WWW-Authenticate": `Bearer realm="alpha-vantage-mcp", resource_metadata="${origin}/.well-known/oauth-protected-resource", scope="mcp:tools"`,
              ...CORS_HEADERS,
            },
          }
        );
      }

      let effectiveApiKey = queryApiKey || env.ALPHAVANTAGE_API_KEY;
      if (authHeader) {
        const token = authHeader.replace(/^Bearer\s+/i, "").trim();
        if (!token.startsWith("av_mcp_token_") && !env.ALPHAVANTAGE_API_KEY) {
          effectiveApiKey = token;
        }
      }

      if (!effectiveApiKey) {
        return jsonResponse(
          {
            jsonrpc: "2.0",
            error: {
              code: -32002,
              message: "伺服器尚未設定 ALPHAVANTAGE_API_KEY Secret，請至 Cloudflare 後台新增。",
            },
            id: null,
          },
          500
        );
      }

      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });

      const server = createMcpServer(effectiveApiKey);
      await server.connect(transport);

      const response = await transport.handleRequest(request);
      const newHeaders = new Headers(response.headers);
      for (const [k, v] of Object.entries(CORS_HEADERS)) {
        newHeaders.set(k, v);
      }

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: newHeaders,
      });
    }

    return new Response("Not Found. Use /mcp for Streamable HTTP MCP endpoint.", {
      status: 404,
      headers: CORS_HEADERS,
    });
  },
};
