import React, { useEffect, useState } from 'react';
import { Check, Copy, Loader2, Play, Terminal } from 'lucide-react';
import type { AuditRunResult, McpResourceDescriptor, McpToolSchema } from '../types/kushim';

interface Props {
  activeRun: AuditRunResult | null;
}

const TOOL_DEFAULT_ARGS: Record<string, (runId?: string) => Record<string, unknown>> = {
  verify_financial_claim: (runId) => ({
    claim_text: 'Synthetic Adversarial Claim: Adjusted operating margin was 23.0% in Q3 FY26.',
    claimed_metric: 'Adjusted Operating Margin',
    claimed_value: '23.0',
    ...(runId ? { filing_id: runId } : {}),
    tolerance_pct: 0.5,
  }),
  reconcile_filing: () => ({
    ticker: 'INFY',
    quarter: 'Q3 FY26',
    quarter_type: 'Q3',
    use_infosys_benchmark: true,
    tolerance_pct: 0.5,
  }),
  validate_statutory_compliance: (runId) => ({
    ...(runId ? { filing_id: runId } : {}),
    framework: 'ALL',
    quarter_type: 'Q3',
  }),
  export_verified_workbook: (runId) => ({
    ...(runId ? { audit_run_id: runId } : {}),
    template: 'standard_4tab',
  }),
};

export const McpGatewayConsole: React.FC<Props> = ({ activeRun }) => {
  const [tools, setTools] = useState<McpToolSchema[]>([]);
  const [resources, setResources] = useState<McpResourceDescriptor[]>([]);
  const [selectedTool, setSelectedTool] = useState<string>('verify_financial_claim');
  const [argsJson, setArgsJson] = useState<string>(
    JSON.stringify(TOOL_DEFAULT_ARGS.verify_financial_claim(activeRun?.audit_run_id), null, 2),
  );
  const [rpcResponse, setRpcResponse] = useState<string>('');
  const [rpcMethodRan, setRpcMethodRan] = useState<string>('');
  const [rpcDurationMs, setRpcDurationMs] = useState<number | null>(null);
  const [isCalling, setIsCalling] = useState(false);
  const [copiedConfig, setCopiedConfig] = useState(false);

  const postMcpJsonRpc = async (method: string, params: Record<string, unknown> = {}) => {
    const t0 = performance.now();
    const res = await fetch('/mcp', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json, text/event-stream',
      },
      body: JSON.stringify({
        jsonrpc: '2.0',
        id: Date.now(),
        method,
        params,
      }),
    });
    const text = await res.text();
    const elapsed = Math.round(performance.now() - t0);
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // keep raw
    }
    return { status: res.status, elapsed, parsed };
  };

  const loadDiscovery = async () => {
    try {
      const [toolsRes, resRes] = await Promise.all([
        postMcpJsonRpc('tools/list'),
        postMcpJsonRpc('resources/list'),
      ]);
      const tObj = toolsRes.parsed as { result?: { tools?: McpToolSchema[] } };
      const rObj = resRes.parsed as { result?: { resources?: McpResourceDescriptor[] } };
      if (Array.isArray(tObj?.result?.tools)) setTools(tObj.result.tools);
      if (Array.isArray(rObj?.result?.resources)) setResources(rObj.result.resources);
    } catch {
      // Handled gracefully
    }
  };

  useEffect(() => {
    void loadDiscovery();
  }, [activeRun?.audit_run_id]);

  const handleSelectTool = (toolName: string) => {
    setSelectedTool(toolName);
    const factory = TOOL_DEFAULT_ARGS[toolName];
    if (factory) {
      setArgsJson(JSON.stringify(factory(activeRun?.audit_run_id), null, 2));
    }
  };

  const handleRunHandshake = async () => {
    setIsCalling(true);
    setRpcMethodRan('initialize');
    try {
      const result = await postMcpJsonRpc('initialize', {
        protocolVersion: '2025-03-26',
        capabilities: {},
        clientInfo: { name: 'kushim-browser-mcp-inspector', version: '1.0.0' },
      });
      setRpcDurationMs(result.elapsed);
      setRpcResponse(JSON.stringify(result.parsed, null, 2));
      await loadDiscovery();
    } finally {
      setIsCalling(false);
    }
  };

  const handleCallTool = async () => {
    setIsCalling(true);
    setRpcMethodRan(`tools/call → ${selectedTool}`);
    try {
      const parsedArgs = JSON.parse(argsJson) as Record<string, unknown>;
      const result = await postMcpJsonRpc('tools/call', {
        name: selectedTool,
        arguments: parsedArgs,
      });
      setRpcDurationMs(result.elapsed);
      setRpcResponse(JSON.stringify(result.parsed, null, 2));
      await loadDiscovery();
    } catch (err) {
      setRpcResponse(
        JSON.stringify(
          { error: err instanceof Error ? err.message : 'Invalid JSON arguments or MCP call failed' },
          null,
          2,
        ),
      );
    } finally {
      setIsCalling(false);
    }
  };

  const handleReadResource = async (uri: string) => {
    setIsCalling(true);
    setRpcMethodRan(`resources/read → ${uri}`);
    try {
      const result = await postMcpJsonRpc('resources/read', { uri });
      setRpcDurationMs(result.elapsed);
      setRpcResponse(JSON.stringify(result.parsed, null, 2));
    } finally {
      setIsCalling(false);
    }
  };

  const mcpEndpointUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/mcp` : 'http://localhost:3000/mcp';

  const clientSnippet = JSON.stringify(
    {
      mcpServers: {
        kushim: {
          type: 'streamable-http',
          url: mcpEndpointUrl,
        },
      },
    },
    null,
    2,
  );

  return (
    <div className="space-y-8">
      {/* Header & Live Endpoint Info */}
      <section className="bg-white border border-[#E4E2DC] p-6">
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#5C626B]">
              @modelcontextprotocol/sdk · Streamable HTTP JSON-RPC 2.0 · Zero-Login Ready
            </p>
            <h1 className="font-serif text-2xl font-medium text-[#141619] mt-1">
              Kushim MCP Server Gateway (<span className="font-mono text-xl">POST /mcp</span>)
            </h1>
          </div>
          <button
            type="button"
            disabled={isCalling}
            onClick={handleRunHandshake}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-[#1B3B6F] hover:bg-[#132C54] disabled:opacity-60 transition-colors cursor-pointer whitespace-nowrap"
          >
            {isCalling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Terminal className="w-3.5 h-3.5" />
            )}
            Test MCP initialize Handshake
          </button>
        </div>

        <div className="mt-5 pt-4 border-t border-[#E4E2DC] grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div>
            <p className="text-xs font-semibold text-[#141619] mb-2">
              Connect Gemini CLI / Google ADK / Claude Desktop
            </p>
            <pre className="p-3.5 text-xs font-mono bg-[#FAFAF8] border border-[#E4E2DC] overflow-x-auto text-[#141619]">
              {clientSnippet}
            </pre>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard.writeText(clientSnippet).catch(() => {});
                setCopiedConfig(true);
                setTimeout(() => setCopiedConfig(false), 1800);
              }}
              className="mt-2 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-white border border-[#E4E2DC] hover:bg-[#F3F2EE] cursor-pointer"
            >
              {copiedConfig ? (
                <>
                  <Check className="w-3.5 h-3.5 text-[#15803D]" />
                  Copied MCP Config
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" />
                  Copy Client Config JSON
                </>
              )}
            </button>
          </div>

          <div>
            <p className="text-xs font-semibold text-[#141619] mb-2">
              Registered MCP Resources ({resources.length} Active)
            </p>
            {resources.length > 0 ? (
              <div className="border border-[#E4E2DC] divide-y divide-[#E4E2DC] max-h-40 overflow-y-auto">
                {resources.map((res) => (
                  <div
                    key={res.uri}
                    className="px-3 py-2 flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <p className="font-mono text-[#1B3B6F] truncate">{res.uri}</p>
                      <p className="text-[11px] text-[#5C626B] truncate">{res.name}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleReadResource(res.uri)}
                      className="px-2.5 py-1 text-[11px] font-mono border border-[#E4E2DC] bg-[#FAFAF8] hover:bg-[#F3F2EE] shrink-0 cursor-pointer"
                    >
                      Read
                    </button>
                  </div>
                ))}
              </div>
            ) : (
              <p className="text-xs text-[#5C626B] border border-[#E4E2DC] p-3.5 bg-[#FAFAF8]">
                Run an audit (or invoke <span className="font-mono">reconcile_filing</span> below)
                to populate live <span className="font-mono">audit://&#123;id&#125;/citations</span>
                , <span className="font-mono">compliance_diff</span>, and{' '}
                <span className="font-mono">workbook.xlsx</span> MCP resources.
              </p>
            )}
          </div>
        </div>
      </section>

      {/* Interactive Tool Executor */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 bg-white border border-[#E4E2DC] p-6 space-y-5">
          <div>
            <h2 className="font-serif text-lg font-medium text-[#141619]">
              Deterministic Verification Tools ({tools.length || 4})
            </h2>
            <p className="text-xs text-[#5C626B] mt-0.5">
              Select a tool, customize JSON arguments, and dispatch a live JSON-RPC 2.0 request.
            </p>
          </div>

          <div className="space-y-2">
            {(tools.length > 0
              ? tools
              : [
                  { name: 'verify_financial_claim', description: 'Gate 1 Decimal claim check', inputSchema: {} },
                  { name: 'reconcile_filing', description: '4-way parallel reconciliation', inputSchema: {} },
                  { name: 'validate_statutory_compliance', description: 'Gate 2 statutory rulebook', inputSchema: {} },
                  { name: 'export_verified_workbook', description: '4-tab live-formula .xlsx', inputSchema: {} },
                ]
            ).map((tool) => (
              <button
                key={tool.name}
                type="button"
                onClick={() => handleSelectTool(tool.name)}
                className={`w-full text-left p-3 border transition-colors cursor-pointer ${
                  selectedTool === tool.name
                    ? 'border-[#1B3B6F] bg-[#F3F2EE]'
                    : 'border-[#E4E2DC] bg-[#FAFAF8] hover:bg-[#F3F2EE]'
                }`}
              >
                <p className="text-xs font-mono font-semibold text-[#141619]">{tool.name}</p>
                <p className="text-[11px] text-[#5C626B] mt-0.5 line-clamp-2">{tool.description}</p>
              </button>
            ))}
          </div>

          <div>
            <label className="block text-xs font-mono text-[#5C626B] mb-1.5">
              JSON-RPC params.arguments
            </label>
            <textarea
              rows={9}
              value={argsJson}
              onChange={(e) => setArgsJson(e.target.value)}
              className="w-full p-3 text-xs font-mono bg-[#FAFAF8] border border-[#E4E2DC] focus:outline-none focus:border-[#1B3B6F]"
            />
          </div>

          <button
            type="button"
            disabled={isCalling}
            onClick={handleCallTool}
            className="w-full inline-flex items-center justify-center gap-2 px-4 py-2.5 text-xs font-semibold text-white bg-[#141619] hover:bg-[#2B2F36] disabled:opacity-60 transition-colors cursor-pointer"
          >
            {isCalling ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
            ) : (
              <Play className="w-3.5 h-3.5" />
            )}
            Execute POST /mcp (tools/call)
          </button>
        </div>

        <div className="lg:col-span-7 bg-white border border-[#E4E2DC] p-6 flex flex-col">
          <div className="flex items-center justify-between pb-3 border-b border-[#E4E2DC]">
            <h2 className="font-serif text-lg font-medium text-[#141619]">
              Live JSON-RPC 2.0 Response
            </h2>
            {rpcMethodRan && (
              <span className="text-xs font-mono text-[#5C626B] tabular-figure">
                {rpcMethodRan} {rpcDurationMs !== null ? `· ${rpcDurationMs}ms` : ''}
              </span>
            )}
          </div>

          <pre className="mt-4 flex-1 p-4 text-xs font-mono bg-[#FAFAF8] border border-[#E4E2DC] overflow-auto max-h-[540px] text-[#141619] leading-relaxed">
            {rpcResponse ||
              '// Click "Execute POST /mcp (tools/call)" or "Test MCP initialize Handshake" to inspect live JSON-RPC 2.0 responses.'}
          </pre>
        </div>
      </section>
    </div>
  );
};
