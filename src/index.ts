import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { z } from "zod";

export interface Env {
  ALPHAVANTAGE_API_KEY?: string;
}

const AV_BASE_URL = "https://www.alphavantage.co/query";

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
      "User-Agent": "alpha-vantage-mcp-cloudflare/1.0",
    },
  });

  if (!response.ok) {
    throw new Error(`Alpha Vantage HTTP 錯誤: ${response.status} ${response.statusText}`);
  }

  const data = (await response.json()) as Record<string, unknown>;

  // 偵測免費版每日 25 次或每分鐘速率限制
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
 * 建立並註冊所有 Alpha Vantage MCP 工具（每個 Stateless 請求建立獨立實例）
 */
function createMcpServer(apiKey: string): McpServer {
  const server = new McpServer({
    name: "alpha-vantage-mcp",
    version: "1.0.1",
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

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // 健康檢查端點（方便驗證服務存活）
    if (url.pathname === "/healthz") {
      return new Response(
        JSON.stringify({ status: "ok", service: "alpha-vantage-mcp", transport: "streamable-http" }),
        {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }
      );
    }

    // MCP Streamable HTTP 主端點
    if (url.pathname === "/mcp") {
      // 支援 CORS 預檢請求
      if (request.method === "OPTIONS") {
        return new Response(null, {
          status: 204,
          headers: {
            "Access-Control-Allow-Origin": "*",
            "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
            "Access-Control-Allow-Headers": "Content-Type, Accept, Mcp-Session-Id, Authorization",
          },
        });
      }

      // 優先讀取 URL Query (?apikey=...)，其次讀取 Header (x-api-key)，最後讀取 Cloudflare Secret
      const apiKey =
        url.searchParams.get("apikey") ||
        request.headers.get("x-api-key") ||
        env.ALPHAVANTAGE_API_KEY;

      if (!apiKey) {
        return new Response(
          JSON.stringify({
            jsonrpc: "2.0",
            error: {
              code: -32001,
              message:
                "缺少 Alpha Vantage API Key。請在 Cloudflare 設定 ALPHAVANTAGE_API_KEY Secret，或在網址加上 ?apikey=你的金鑰",
            },
            id: null,
          }),
          {
            status: 401,
            headers: { "Content-Type": "application/json" },
          }
        );
      }

      // Stateless 模式：sessionIdGenerator 設為 undefined，無須 Durable Objects 即可在免費版穩定運行
      const transport = new WebStandardStreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });

      const server = createMcpServer(apiKey);
      await server.connect(transport);

      const response = await transport.handleRequest(request);

      // 補上 CORS 標頭確保瀏覽器/連接器相容性
      const newHeaders = new Headers(response.headers);
      newHeaders.set("Access-Control-Allow-Origin", "*");

      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: newHeaders,
      });
    }

    return new Response("Not Found. Use /mcp for Streamable HTTP MCP endpoint.", {
      status: 404,
    });
  },
};
