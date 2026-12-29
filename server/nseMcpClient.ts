import { computeValuationMultiples } from './gate1Decimal.ts';
import type {
  NseCorporateAction,
  NseHistoryPoint,
  NseMarketTelemetry,
  NsePeerSnapshot,
  NseToolCallTrace,
} from '../src/types/kushim.ts';

const NSE_BHAVCOPY_MCP_URL = 'https://mcp.nseindia.in/bhavcopy/cm/mcp';
const NSE_CMMKT_MCP_URL = 'https://mcp.nseindia.in/cmmkt/mcp';

const NSE_DISCLAIMER =
  'Market data sourced live from the Official NSE MCP Servers (mcp.nseindia.in) for informational and deterministic financial verification purposes only per NSE MCP terms. Not investment advice under SEBI (Research Analysts) Regulations, 2014 Reg 2(1)(u).';

const DEFAULT_TIMEOUT_MS = 20_000;

interface JsonRpcResponse {
  jsonrpc?: string;
  id?: number | string;
  result?: {
    content?: Array<{ type: string; text?: string }>;
    structuredContent?: unknown;
    tools?: Array<{ name: string; description?: string; inputSchema?: unknown }>;
    isError?: boolean;
  };
  error?: { code: number; message: string; data?: unknown };
}

class NseMcpSession {
  private url: string;
  private serverTag: 'bhavcopy' | 'cmmkt';
  private sessionId: string | null = null;
  private initialized = false;
  private reqCounter = 1;
  private signal: AbortSignal;

  constructor(url: string, serverTag: 'bhavcopy' | 'cmmkt', signal: AbortSignal) {
    this.url = url;
    this.serverTag = serverTag;
    this.signal = signal;
  }

  private async postRpc(
    method: string,
    params?: Record<string, unknown>,
    isNotification = false,
  ): Promise<JsonRpcResponse | null> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      'User-Agent': 'Kushim-Financial-Verification-MCP/1.0',
    };
    if (this.sessionId) {
      headers['mcp-session-id'] = this.sessionId;
    }

    const body: Record<string, unknown> = {
      jsonrpc: '2.0',
      method,
    };
    if (!isNotification) {
      body.id = this.reqCounter++;
    }
    if (params !== undefined) {
      body.params = params;
    }

    const res = await fetch(this.url, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: this.signal,
    });

    const sid = res.headers.get('mcp-session-id');
    if (sid) this.sessionId = sid;

    if (res.status === 202 || res.status === 204 || isNotification) {
      return null;
    }

    const rawText = await res.text();
    if (!res.ok) {
      throw new Error(`NSE MCP HTTP ${res.status}: ${rawText.slice(0, 220)}`);
    }

    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('text/event-stream') || rawText.includes('\ndata:')) {
      return parseSseJsonRpc(rawText);
    }

    return JSON.parse(rawText) as JsonRpcResponse;
  }

  async ensureInitialized(): Promise<void> {
    if (this.initialized) return;
    await this.postRpc('initialize', {
      protocolVersion: '2025-03-26',
      capabilities: {},
      clientInfo: { name: 'kushim-verification-engine', version: '1.0.0' },
    });
    try {
      await this.postRpc('notifications/initialized', {}, true);
    } catch {
      // Stateless NSE MCP servers may not require initialized notification
    }
    this.initialized = true;
  }

  async callTool(
    name: string,
    args: Record<string, unknown>,
    traces: NseToolCallTrace[],
  ): Promise<unknown> {
    const t0 = Date.now();
    try {
      await this.ensureInitialized();
      const resp = await this.postRpc('tools/call', { name, arguments: args });
      const duration = Date.now() - t0;
      if (resp?.error) {
        traces.push({
          server: this.serverTag,
          tool: name,
          duration_ms: duration,
          ok: false,
          error: resp.error.message,
        });
        return null;
      }
      if (resp?.result?.isError) {
        const errTxt =
          resp.result.content?.map((c) => c.text ?? '').join(' ') ?? 'Tool returned isError';
        traces.push({
          server: this.serverTag,
          tool: name,
          duration_ms: duration,
          ok: false,
          error: errTxt.slice(0, 180),
        });
        return null;
      }
      traces.push({
        server: this.serverTag,
        tool: name,
        duration_ms: duration,
        ok: true,
      });
      return extractMcpPayload(resp?.result);
    } catch (err) {
      traces.push({
        server: this.serverTag,
        tool: name,
        duration_ms: Date.now() - t0,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
      return null;
    }
  }

  async close(): Promise<void> {
    // Trap benign stateless "Session termination failed: 501" per Section 5.2 guardrails
    if (!this.sessionId) return;
    try {
      const res = await fetch(this.url, {
        method: 'DELETE',
        headers: { 'mcp-session-id': this.sessionId },
        signal: AbortSignal.timeout(1500),
      });
      if (res.status === 501) return;
    } catch {
      // Safely trapped
    }
  }
}

function parseSseJsonRpc(raw: string): JsonRpcResponse {
  const lines = raw.split(/\r?\n/);
  let lastParsed: JsonRpcResponse | null = null;
  for (const line of lines) {
    if (line.startsWith('data:')) {
      const payload = line.slice(5).trim();
      if (!payload || payload === '[DONE]') continue;
      try {
        lastParsed = JSON.parse(payload) as JsonRpcResponse;
      } catch {
        // Ignore non-JSON SSE chunks
      }
    }
  }
  if (!lastParsed) {
    throw new Error('Empty SSE stream from Official NSE MCP server');
  }
  return lastParsed;
}

function extractMcpPayload(result: JsonRpcResponse['result']): unknown {
  if (!result) return null;
  if (result.structuredContent !== undefined) return result.structuredContent;
  const textParts = (result.content ?? [])
    .filter((c) => c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text as string);
  const combined = textParts.join('\n').trim();
  if (!combined) return null;
  try {
    return JSON.parse(combined);
  } catch {
    return combined;
  }
}

/**
 * Queries live Official NSE MCP Servers (cmmkt + bhavcopy) using exact verified tool schemas
 * under a strict 20-second AbortController timeout. Zero mock fallbacks.
 */
export async function fetchLiveNseTelemetry(params: {
  ticker: string;
  auditedReportedEpsAnnualized?: string | null;
  auditedAdjustedEpsAnnualized?: string | null;
  timeoutMs?: number;
}): Promise<NseMarketTelemetry> {
  const ticker = params.ticker.trim().toUpperCase().replace(/[^A-Z0-9&-]/g, '');
  const timeoutMs = params.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const traces: NseToolCallTrace[] = [];

  const cmmkt = new NseMcpSession(NSE_CMMKT_MCP_URL, 'cmmkt', controller.signal);
  const bhavcopy = new NseMcpSession(NSE_BHAVCOPY_MCP_URL, 'bhavcopy', controller.signal);

  const peerSymbols = getPeerBasket(ticker);
  const indexName = getSectorIndex(ticker);

  const now = new Date();
  const todayIso = formatIsoDate(now);
  const twoYearsAgoIso = formatIsoDate(new Date(now.getTime() - 730 * 24 * 60 * 60 * 1000));

  try {
    // Initialize both NSE MCP sessions once before fanning out tool calls
    await Promise.allSettled([cmmkt.ensureInitialized(), bhavcopy.ensureInitialized()]);

    const [
      dataStatusRaw,
      quoteRaw,
      week52Raw,
      indexValRaw,
      historyRaw,
      volumeRaw,
      corpActionsRaw,
      peersRaw,
      bulkPeersRaw,
    ] = await Promise.all([
      cmmkt.callTool('cm_get_data_status', {}, traces),
      cmmkt.callTool('cm_get_stock_quote', { symbol: ticker }, traces),
      bhavcopy.callTool('get_52_week_high_low', { symbol: ticker }, traces),
      bhavcopy.callTool(
        'get_index_valuation',
        { indexName, months: 6, date: 'today' },
        traces,
      ),
      bhavcopy.callTool(
        'get_stock_history',
        { symbol: ticker, months: 1, endDate: 'today' },
        traces,
      ),
      bhavcopy.callTool('get_volume_analysis', { symbol: ticker, days: 30 }, traces),
      bhavcopy.callTool(
        'get_corporate_actions',
        { symbol: ticker, fromDate: twoYearsAgoIso, toDate: todayIso },
        traces,
      ),
      bhavcopy.callTool('compare_stocks', { symbols: peerSymbols, months: 6 }, traces),
      bhavcopy.callTool('get_bulk_quote', { symbols: peerSymbols }, traces),
    ]);

    const parsedQuote = parseQuoteFields(quoteRaw);
    const parsed52W = parse52WeekFields(week52Raw, quoteRaw);
    const historyPoints = parseHistoryPoints(historyRaw);
    const corporateActions = parseCorporateActions(corpActionsRaw, ticker);
    const peers = parsePeers(bulkPeersRaw, peersRaw, peerSymbols);
    const indexPe = parseIndexPe(indexValRaw);
    const volumeSummary = parseVolumeSummary(volumeRaw);
    const dataFreshness = parseDataFreshness(dataStatusRaw, parsedQuote.timestamp);

    const effectiveLtp =
      parsedQuote.ltp ??
      (historyPoints.length > 0 ? historyPoints[historyPoints.length - 1].close : null);

    const multiples = computeValuationMultiples({
      ltpStr: effectiveLtp,
      reportedEpsAnnualizedStr: params.auditedReportedEpsAnnualized ?? null,
      adjustedEpsAnnualizedStr: params.auditedAdjustedEpsAnnualized ?? null,
      indexPeStr: indexPe,
    });

    const successCount = traces.filter((t) => t.ok).length;
    const status: 'LIVE' | 'PARTIAL' | 'ERROR' =
      successCount === 0 ? 'ERROR' : effectiveLtp ? 'LIVE' : 'PARTIAL';

    return {
      ticker,
      status,
      fetched_at: new Date().toISOString(),
      timeout_ms: timeoutMs,
      data_freshness: dataFreshness,
      ltp_inr: effectiveLtp,
      day_change_inr: parsedQuote.change,
      day_change_pct: parsedQuote.pChange,
      week_52_high: parsed52W.high,
      week_52_low: parsed52W.low,
      index_name: indexName,
      index_pe: indexPe,
      audited_reported_eps_annualized: params.auditedReportedEpsAnnualized ?? null,
      audited_adjusted_eps_annualized: params.auditedAdjustedEpsAnnualized ?? null,
      reported_pe: multiples.reportedPe,
      adjusted_pe: multiples.adjustedPe,
      pe_spread_vs_index: multiples.spreadVsIndex,
      earnings_window_history: historyPoints.slice(-10),
      volume_analysis_summary: volumeSummary,
      corporate_actions: corporateActions.slice(0, 8),
      peers,
      tool_traces: traces,
      error_message:
        status === 'ERROR'
          ? `Official NSE MCP servers did not return live data within ${timeoutMs}ms: ${traces
              .filter((t) => t.error)
              .slice(0, 2)
              .map((t) => `${t.tool}: ${t.error}`)
              .join(' | ')}`
          : undefined,
      disclaimer: NSE_DISCLAIMER,
    };
  } finally {
    clearTimeout(timer);
    await Promise.allSettled([cmmkt.close(), bhavcopy.close()]);
  }
}

export async function searchNseSymbols(
  query: string,
): Promise<Array<{ symbol: string; name?: string }>> {
  const clean = query.trim().toUpperCase().replace(/[^A-Z0-9\s&-]/g, '');
  if (!clean) return [];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12_000);
  const bhavcopy = new NseMcpSession(NSE_BHAVCOPY_MCP_URL, 'bhavcopy', controller.signal);
  const traces: NseToolCallTrace[] = [];
  try {
    const res = await bhavcopy.callTool('search_symbols', { query: clean }, traces);
    const list = findArrayDeep(res);
    return list
      .slice(0, 10)
      .map((item) => {
        if (typeof item === 'string') return { symbol: item };
        const r = item as Record<string, unknown>;
        return {
          symbol: String(r.symbol ?? r.SYMBOL ?? r.ticker ?? ''),
          name:
            r.companyName || r.company_name || r.name
              ? String(r.companyName ?? r.company_name ?? r.name)
              : undefined,
        };
      })
      .filter((x) => x.symbol);
  } finally {
    clearTimeout(timer);
    await bhavcopy.close();
  }
}

// ---------------------------------------------------------------------------
// Live Official NSE MCP Response Parsers
// ---------------------------------------------------------------------------
function getPeerBasket(ticker: string): string[] {
  const it = ['INFY', 'TCS', 'WIPRO', 'HCLTECH'];
  if (it.includes(ticker)) return it;
  const banks = ['HDFCBANK', 'ICICIBANK', 'SBIN', 'KOTAKBANK'];
  if (banks.includes(ticker)) return banks;
  return [ticker, 'INFY', 'TCS', 'RELIANCE'].slice(0, 4);
}

function getSectorIndex(ticker: string): string {
  if (['INFY', 'TCS', 'WIPRO', 'HCLTECH', 'TECHM', 'LTIM'].includes(ticker)) return 'Nifty IT';
  if (['HDFCBANK', 'ICICIBANK', 'SBIN', 'KOTAKBANK', 'AXISBANK'].includes(ticker))
    return 'Nifty Bank';
  return 'Nifty 50';
}

function formatIsoDate(d: Date): string {
  return d.toISOString().slice(0, 10);
}

function pickNumberDeep(obj: unknown, keys: string[]): string | null {
  if (obj === null || obj === undefined) return null;
  if (typeof obj === 'string') {
    for (const k of keys) {
      const rx = new RegExp(`${k}[^\\d+-]{0,20}([+-]?\\d[\\d,]*(?:\\.\\d+)?)`, 'i');
      const m = obj.match(rx);
      if (m) return m[1].replace(/,/g, '');
    }
    return null;
  }
  if (typeof obj !== 'object') return null;

  const queue: unknown[] = [obj];
  const lowerKeys = keys.map((k) => k.toLowerCase());
  while (queue.length > 0) {
    const curr = queue.shift();
    if (!curr || typeof curr !== 'object') continue;
    if (Array.isArray(curr)) {
      curr.forEach((x) => queue.push(x));
      continue;
    }
    for (const [k, v] of Object.entries(curr as Record<string, unknown>)) {
      if (lowerKeys.includes(k.toLowerCase())) {
        if (typeof v === 'number' && Number.isFinite(v)) return String(v);
        if (typeof v === 'string') {
          const cleaned = v.replace(/[₹,\s%]/g, '');
          if (/^[+-]?\d+(\.\d+)?$/.test(cleaned)) return cleaned;
        }
      }
      if (v && typeof v === 'object') queue.push(v);
    }
  }
  return null;
}

function pickStringDeep(obj: unknown, keys: string[]): string | null {
  if (!obj || typeof obj !== 'object') return null;
  const queue: unknown[] = [obj];
  const lowerKeys = keys.map((k) => k.toLowerCase());
  while (queue.length > 0) {
    const curr = queue.shift();
    if (!curr || typeof curr !== 'object') continue;
    if (Array.isArray(curr)) {
      curr.forEach((x) => queue.push(x));
      continue;
    }
    for (const [k, v] of Object.entries(curr as Record<string, unknown>)) {
      if (lowerKeys.includes(k.toLowerCase()) && typeof v === 'string' && v.trim()) {
        return v.trim();
      }
      if (v && typeof v === 'object') queue.push(v);
    }
  }
  return null;
}

function parseQuoteFields(raw: unknown): {
  ltp: string | null;
  change: string | null;
  pChange: string | null;
  timestamp: string | null;
} {
  const ltp = pickNumberDeep(raw, [
    'lastTradedPrice',
    'lastPrice',
    'ltp',
    'last_price',
    'closePrice',
    'close',
  ]);
  const change = pickNumberDeep(raw, ['change', 'netChange', 'net_change']);
  const pChange = pickNumberDeep(raw, [
    'perChange',
    'pChange',
    'pctChange',
    'percent_change',
    'change_pct',
  ]);
  const timestamp = pickStringDeep(raw, ['latestTimestamp', 'updatedAt', 'timestamp', 'as_of']);
  return { ltp, change, pChange, timestamp };
}

function parse52WeekFields(
  raw: unknown,
  quoteRaw: unknown,
): { high: string | null; low: string | null } {
  const high =
    pickNumberDeep(quoteRaw, ['fiftyTwoWeekHigh', 'high52', 'week52High', '52_week_high']) ??
    pickNumberDeep(raw, ['high52w', 'fiftyTwoWeekHigh', 'week_52_high', 'high', 'max']);
  const low =
    pickNumberDeep(quoteRaw, ['fiftyTwoWeekLow', 'low52', 'week52Low', '52_week_low']) ??
    pickNumberDeep(raw, ['low52w', 'fiftyTwoWeekLow', 'week_52_low', 'low', 'min']);
  return { high, low };
}

function parseIndexPe(raw: unknown): string | null {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const rec = raw as Record<string, unknown>;
    if (rec.pe && typeof rec.pe === 'object' && !Array.isArray(rec.pe)) {
      const nested = pickNumberDeep(rec.pe, ['current', 'latest', 'value', 'close', 'median']);
      if (nested) return nested;
    }
  }
  return pickNumberDeep(raw, [
    'currentPe',
    'current_pe',
    'latestPe',
    'latest_pe',
    'pe',
    'p_e',
    'pe_ratio',
    'priceToEarnings',
  ]);
}

function parseHistoryPoints(raw: unknown): NseHistoryPoint[] {
  const arr = findArrayDeep(raw);
  const points: NseHistoryPoint[] = [];
  for (const row of arr) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const date = String(r.date ?? r.tradeDate ?? r.trade_date ?? r.DATE ?? '');
    const close = pickNumberDeep(r, ['close', 'closePrice', 'close_price', 'CLOSE', 'ltp']);
    if (!date || !close) continue;
    points.push({
      date,
      open: pickNumberDeep(r, ['open', 'openPrice', 'open_price', 'OPEN']) ?? close,
      high: pickNumberDeep(r, ['high', 'highPrice', 'high_price', 'HIGH']) ?? close,
      low: pickNumberDeep(r, ['low', 'lowPrice', 'low_price', 'LOW']) ?? close,
      close,
      volume:
        pickNumberDeep(r, ['volume', 'totalTradedQuantity', 'tradedVolume', 'TOTTRDQTY', 'qty']) ??
        '0',
    });
  }
  return points;
}

function parseCorporateActions(raw: unknown, ticker: string): NseCorporateAction[] {
  const arr = findArrayDeep(raw);
  const items: NseCorporateAction[] = [];
  for (const row of arr) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const subject = String(
      r.subject ?? r.purpose ?? r.PURPOSE ?? r.action ?? r.description ?? '',
    );
    const exDate = String(r.exDate ?? r.ex_date ?? r.EX_DATE ?? r.date ?? '');
    if (!subject && !exDate) continue;
    items.push({
      symbol: String(r.symbol ?? ticker),
      subject: subject || 'Corporate Action',
      ex_date: exDate || 'N/A',
      record_date:
        r.recordDate || r.record_date ? String(r.recordDate ?? r.record_date) : undefined,
      series: r.series ? String(r.series) : undefined,
    });
  }
  return items;
}

function parsePeers(
  bulkRaw: unknown,
  compareRaw: unknown,
  symbols: string[],
): NsePeerSnapshot[] {
  const bulkArr = findArrayDeep(bulkRaw);
  const compareArr = findArrayDeep(compareRaw);
  const bySymbol = new Map<string, NsePeerSnapshot>();

  for (const row of bulkArr) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const sym = String(r.symbol ?? r.SYMBOL ?? '').toUpperCase();
    if (!sym) continue;
    bySymbol.set(sym, {
      symbol: sym,
      ltp: pickNumberDeep(r, ['close', 'ltp', 'lastTradedPrice', 'closePrice', 'price']),
      change_pct: pickNumberDeep(r, ['changePct', 'perChange', 'pChange', 'change_pct', 'pctChange']),
      volume: pickNumberDeep(r, ['volume', 'totalTradedQuantity', 'tradedVolume']),
      raw: r,
    });
  }

  for (const row of compareArr) {
    if (!row || typeof row !== 'object') continue;
    const r = row as Record<string, unknown>;
    const sym = String(r.symbol ?? r.SYMBOL ?? '').toUpperCase();
    if (!sym) continue;
    const existing = bySymbol.get(sym) ?? { symbol: sym };
    bySymbol.set(sym, {
      ...existing,
      ltp:
        existing.ltp ??
        pickNumberDeep(r, ['endPrice', 'end_price', 'close', 'latestPrice', 'ltp']),
      change_pct:
        existing.change_pct ??
        pickNumberDeep(r, ['returnPct', 'return_pct', 'totalReturnPct', 'pctChange']),
      volume:
        existing.volume ?? pickNumberDeep(r, ['avgVolume', 'avg_volume', 'volume']),
    });
  }

  if (bySymbol.size > 0) {
    return symbols
      .map((s) => bySymbol.get(s))
      .filter((x): x is NsePeerSnapshot => Boolean(x));
  }

  return Array.from(bySymbol.values());
}

function parseVolumeSummary(raw: unknown): string | null {
  if (!raw) return null;
  if (typeof raw === 'string') return raw.slice(0, 360);
  if (typeof raw === 'object') {
    const latest = pickNumberDeep(raw, ['latestVolume', 'latest_volume', 'currentVolume', 'volume']);
    const avg = pickNumberDeep(raw, ['avgVolume', 'averageVolume', 'avg_volume', 'meanVolume']);
    const ratio = pickNumberDeep(raw, ['volumeRatio', 'volume_ratio', 'relativeVolume', 'spikeRatio']);
    const parts: string[] = [];
    if (latest) parts.push(`Latest Vol: ${Number(latest).toLocaleString('en-IN')}`);
    if (avg) parts.push(`30D Avg Vol: ${Number(avg).toLocaleString('en-IN')}`);
    if (ratio) parts.push(`Vol Ratio: ${ratio}x`);
    if (parts.length > 0) return parts.join(' · ');
    return JSON.stringify(raw).slice(0, 260);
  }
  return null;
}

function parseDataFreshness(raw: unknown, quoteTimestamp: string | null): string {
  if (quoteTimestamp) return `Live NSE MCP (${quoteTimestamp})`;
  const ts = pickStringDeep(raw, ['latestTimestamp', 'updatedAt', 'last_updated', 'as_of', 'status']);
  if (ts) return `Live NSE MCP (${ts})`;
  return 'Live Official NSE MCP';
}

function findArrayDeep(raw: unknown): unknown[] {
  if (Array.isArray(raw)) return raw;
  if (!raw || typeof raw !== 'object') return [];
  for (const v of Object.values(raw as Record<string, unknown>)) {
    if (Array.isArray(v) && v.length > 0) return v;
  }
  for (const v of Object.values(raw as Record<string, unknown>)) {
    if (v && typeof v === 'object') {
      const nested = findArrayDeep(v);
      if (nested.length > 0) return nested;
    }
  }
  return [];
}
