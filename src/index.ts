export interface Env {
  ALPHAVANTAGE_API_KEY?: string;
}

const AV_BASE_URL = "https://www.alphavantage.co/query";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "*",
  "Access-Control-Expose-Headers": "Mcp-Session-Id",
};

const TOOLS = [
  {
    name: "get_global_quote",
    description: "取得美股或 ETF 的最新報價、漲跌幅與成交量（例如 SCHG, BRK-B, IAUM, PLTR）",
    inputSchema: {
      type: "object",
      properties: {
        symbol: {
          type: "string",
          description: "美股代碼，例如 SCHG、BRK-B、PLTR",
        },
      },
      required: ["symbol"],
    },
  },
  {
    name: "get_daily_prices",
    description: "取得美股或 ETF 的歷史每日開高低收與成交量（OHLCV）",
    inputSchema: {
      type: "object",
      properties: {
        symbol: {
          type: "string",
          description: "美股代碼，例如 SCHG、BRK-B、IAUM、PLTR",
        },
        outputsize: {
          type: "string",
          enum: ["compact", "full"],
          default: "compact",
          description: "compact 回傳最近 100 筆交易日；full 回傳完整 20 年歷史資料",
        },
      },
      required: ["symbol"],
    },
  },
  {
    name: "get_company_overview",
    description: "取得公司基本面資訊、市值、本益比（P/E）、股價淨值比（P/B）、EPS、殖利率與 52 週高低點",
    inputSchema: {
      type: "object",
      properties: {
        symbol: {
          type: "string",
          description: "美股個股代碼，例如 PLTR、BRK-B、AAPL",
        },
      },
      required: ["symbol"],
    },
  },
  {
    name: "get_earnings",
    description: "取得公司歷年年度與季度實際 EPS、預估 EPS 及盈餘驚喜（Earnings Surprise）",
    inputSchema: {
      type: "object",
      properties: {
        symbol: {
          type: "string",
          description: "美股個股代碼，例如 PLTR、BRK-B",
        },
      },
      required: ["symbol"],
    },
  },
  {
    name: "get_income_statement",
    description: "取得公司年度與季度損益表（營收、毛利、營業利益、淨利）",
    inputSchema: {
      type: "object",
      properties: {
        symbol: {
          type: "string",
          description: "美股個股代碼，例如 PLTR",
        },
      },
      required: ["symbol"],
    },
  },
  {
    name: "get_rsi",
    description: "計算指定標的之 RSI 相對強弱技術指標",
    inputSchema: {
      type: "object",
      properties: {
        symbol: {
          type: "string",
          description: "美股代碼，例如 SCHG、PLTR",
        },
        interval: {
          type: "string",
          enum: ["daily", "weekly", "monthly"],
          default: "daily",
          description: "K 線週期",
        },
        time_period: {
          type: "integer",
          default: 14,
          description: "計算期數，預設為 14",
        },
        series_type: {
          type: "string",
          enum: ["close", "open", "high", "low"],
          default: "close",
          description: "計算價格基準，預設為 close",
        },
      },
      required: ["symbol"],
    },
  },
  {
    name: "get_sma",
    description: "計算指定標的之簡單移動平均線（SMA，例如 20 日、50 日、200 日均線）",
    inputSchema: {
      type: "object",
      properties: {
        symbol: {
          type: "string",
          description: "美股代碼，例如 SCHG、PLTR",
        },
        interval: {
          type: "string",
          enum: ["daily", "weekly", "monthly"],
          default: "daily",
          description: "K 線週期",
        },
        time_period: {
          type: "integer",
          default: 50,
          description: "均線天數，例如 20、50、200",
        },
        series_type: {
          type: "string",
          enum: ["close", "open", "high", "low"],
          default: "close",
          description: "計算價格基準，預設為 close",
        },
      },
      required: ["symbol"],
    },
  },
  {
    name: "get_news_sentiment",
    description: "取得指定美股代碼的最新財經新聞與 AI 情緒評分",
    inputSchema: {
      type: "object",
      properties: {
        tickers: {
          type: "string",
          description: "美股代碼，多檔可用逗號分隔，例如 PLTR 或 SCHG,BRK-B",
        },
        limit: {
          type: "integer",
          default: 10,
          description: "回傳新聞則數上限，預設 10",
        },
      },
      required: ["tickers"],
    },
  },
];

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
      "User-Agent": "alpha-vantage-mcp-cloudflare/1.4",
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

async function executeTool(
  name: string,
  args: Record<string, unknown>,
  apiKey: string
): Promise<string> {
  switch (name) {
    case "get_global_quote":
      return fetchAlphaVantage(
        { function: "GLOBAL_QUOTE", symbol: String(args.symbol || "") },
        apiKey
      );
    case "get_daily_prices":
      return fetchAlphaVantage(
        {
          function: "TIME_SERIES_DAILY",
          symbol: String(args.symbol || ""),
          outputsize: args.outputsize ? String(args.outputsize) : "compact",
        },
        apiKey
      );
    case "get_company_overview":
      return fetchAlphaVantage(
        { function: "OVERVIEW", symbol: String(args.symbol || "") },
        apiKey
      );
    case "get_earnings":
      return fetchAlphaVantage(
        { function: "EARNINGS", symbol: String(args.symbol || "") },
        apiKey
      );
    case "get_income_statement":
      return fetchAlphaVantage(
        { function: "INCOME_STATEMENT", symbol: String(args.symbol || "") },
        apiKey
      );
    case "get_rsi":
      return fetchAlphaVantage(
        {
          function: "RSI",
          symbol: String(args.symbol || ""),
          interval: args.interval ? String(args.interval) : "daily",
          time_period: String(args.time_period ?? 14),
          series_type: args.series_type ? String(args.series_type) : "close",
        },
        apiKey
      );
    case "get_sma":
      return fetchAlphaVantage(
        {
          function: "SMA",
          symbol: String(args.symbol || ""),
          interval: args.interval ? String(args.interval) : "daily",
          time_period: String(args.time_period ?? 50),
          series_type: args.series_type ? String(args.series_type) : "close",
        },
        apiKey
      );
    case "get_news_sentiment":
      return fetchAlphaVantage(
        {
          function: "NEWS_SENTIMENT",
          tickers: String(args.tickers || ""),
          limit: String(args.limit ?? 10),
        },
        apiKey
      );
    default:
      throw new Error(`Unknown tool: ${name}`);
  }
}

function jsonRpcOk(id: unknown, result: unknown, sessionId?: string): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...CORS_HEADERS,
  };
  if (sessionId) {
    headers["Mcp-Session-Id"] = sessionId;
  }
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: id ?? null,
      result,
    }),
    { status: 200, headers }
  );
}

function jsonRpcErr(id: unknown, code: number, message: string, status = 200): Response {
  return new Response(
    JSON.stringify({
      jsonrpc: "2.0",
      id: id ?? null,
      error: { code, message },
    }),
    {
      status,
      headers: {
        "Content-Type": "application/json",
        ...CORS_HEADERS,
      },
    }
  );
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    const pathname = url.pathname.replace(/\/+$/, "") || "/";

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    // 健康檢查端點
    if (pathname === "/healthz" || pathname === "/") {
      return new Response(
        JSON.stringify(
          {
            status: "ok",
            service: "alpha-vantage-mcp",
            version: "1.4.0",
            transport: "streamable-http-jsonrpc",
            has_api_key_secret: Boolean(env.ALPHAVANTAGE_API_KEY),
          },
          null,
          2
        ),
        {
          status: 200,
          headers: { "Content-Type": "application/json", ...CORS_HEADERS },
        }
      );
    }

    // 同時支援 /mcp 與 /sse 路徑，避免任何客戶端路徑習慣問題
    if (pathname === "/mcp" || pathname === "/sse") {
      // Streamable HTTP 規範：客戶端在 POST initialize 後可能會發送 GET 嘗試開啟 SSE 監聽流
      // 若不支援長連線 SSE，依 MCP 2025-03-26 規範應明確回傳 405 Method Not Allowed（而不是 406 或掛起）
      if (request.method === "GET") {
        return new Response("Method Not Allowed", {
          status: 405,
          headers: {
            Allow: "POST, DELETE, OPTIONS",
            ...CORS_HEADERS,
          },
        });
      }

      if (request.method === "DELETE") {
        return new Response(null, { status: 204, headers: CORS_HEADERS });
      }

      if (request.method !== "POST") {
        return new Response("Method Not Allowed", { status: 405, headers: CORS_HEADERS });
      }

      let payload: Record<string, unknown>;
      try {
        payload = (await request.json()) as Record<string, unknown>;
      } catch {
        return jsonRpcErr(null, -32700, "Parse error: Invalid JSON", 400);
      }

      const id = payload.id;
      const method = String(payload.method || "");
      const params = (payload.params as Record<string, unknown>) || {};

      // JSON-RPC Notification（無 id，例如 notifications/initialized）必須回傳 202 Accepted 空主體
      if (id === undefined || id === null && method.startsWith("notifications/")) {
        return new Response(null, { status: 202, headers: CORS_HEADERS });
      }

      const incomingSessionId = request.headers.get("Mcp-Session-Id");
      const sessionId = incomingSessionId || crypto.randomUUID();

      // 1. initialize 握手（動態配合客戶端的 protocolVersion，確保 100% 相容）
      if (method === "initialize") {
        const clientVersion =
          typeof params.protocolVersion === "string" ? params.protocolVersion : "2025-03-26";
        return jsonRpcOk(
          id,
          {
            protocolVersion: clientVersion,
            capabilities: {
              tools: {
                listChanged: false,
              },
            },
            serverInfo: {
              name: "alpha-vantage-mcp",
              version: "1.4.0",
            },
          },
          sessionId
        );
      }

      // 2. ping 檢測
      if (method === "ping") {
        return jsonRpcOk(id, {}, sessionId);
      }

      // 3. tools/list 列出所有工具
      if (method === "tools/list") {
        return jsonRpcOk(id, { tools: TOOLS }, sessionId);
      }

      // 4. tools/call 執行工具
      if (method === "tools/call") {
        const apiKey = url.searchParams.get("apikey") || env.ALPHAVANTAGE_API_KEY;
        if (!apiKey) {
          return jsonRpcOk(
            id,
            {
              content: [
                {
                  type: "text",
                  text: "錯誤：Cloudflare Worker 尚未設定 ALPHAVANTAGE_API_KEY Secret，請至 Cloudflare 後台 Variables and Secrets 新增。",
                },
              ],
              isError: true,
            },
            sessionId
          );
        }

        const toolName = String(params.name || "");
        const toolArgs = (params.arguments as Record<string, unknown>) || {};

        try {
          const resultText = await executeTool(toolName, toolArgs, apiKey);
          return jsonRpcOk(
            id,
            {
              content: [{ type: "text", text: resultText }],
              isError: false,
            },
            sessionId
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          return jsonRpcOk(
            id,
            {
              content: [{ type: "text", text: `執行工具失敗: ${message}` }],
              isError: true,
            },
            sessionId
          );
        }
      }

      return jsonRpcErr(id, -32601, `Method not found: ${method}`);
    }

    return new Response("Not Found. Use /mcp for MCP endpoint.", {
      status: 404,
      headers: CORS_HEADERS,
    });
  },
};
