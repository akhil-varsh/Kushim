<div align="center">

# KUSHIM

### Dual-Gate Financial Verification Platform & Streamable HTTP MCP Server

*Named after the earliest recorded accountant in human history (Uruk, c. 3200 BCE).*

[![Architecture](https://img.shields.io/badge/Architecture-Dual--Gate_Deterministic-1B3B6F?style=flat-square)](#5-stage-dual-gate-architecture)
[![Arithmetic](https://img.shields.io/badge/Gate_1-decimal.js_28--Digit_Fixed--Point-0F5132?style=flat-square)](#gate-1--fixed-point-decimal-engine)
[![Statutory](https://img.shields.io/badge/Gate_2-SEBI_%C2%B7_Ind_AS_%C2%B7_MCA_V3_%C2%B7_SA_230-141619?style=flat-square)](#gate-2--versioned-indian-statutory-rulebook-7-mandates)
[![MCP](https://img.shields.io/badge/Protocol-Streamable_HTTP_MCP_(POST_%2Fmcp)-7C2D12?style=flat-square)](#streamable-http-mcp-server-post-mcp)
[![TypeScript](https://img.shields.io/badge/Stack-React_19_%C2%B7_Express_%C2%B7_TypeScript-3178C6?style=flat-square)](#tech-stack)

> **Core Invariant:** *"AI can fail a check — never pass one."*  
> Language models only extract structured facts with page coordinates and draft prose around verified numbers. Every calculation, unit conversion, margin bridge, and statutory pass/fail verdict is executed deterministically in code.

</div>

---

## Why Kushim Exists

| | Plain-English Summary |
| :--- | :--- |
| **1. The Problem** | Listed companies publish 40+ page Board financial PDFs, XBRL XML filings, press releases, and executive earnings calls within tight 24-hour exchange windows. General-purpose AI hallucinates arithmetic, drops rounding precision, and misses buried footnotes—risking **₹800+ Cr valuation misstatements** or **₹5,000/day (+18% GST) SEBI SOP filing penalties**. |
| **2. How Kushim Solves It** | Kushim separates **reading** from **verifying**. Parallel extraction workers (`gemini-4-hydrogen`) read the documents and tag every figure with its exact `[p. X]` and `Note X.X` source coordinate, while live market data streams from NSE. Deterministic TypeScript engines (**Gate 1** fixed-point math + **Gate 2** Indian regulatory rules) then verify every number before anything can pass. |
| **3. Who Uses It** | **CFO & Compliance Teams** running pre-filing tie-outs prior to NEAPS / BSE Listing Centre / MCA V3 upload; **Chartered Accountants** assembling ICAI SA 230 working papers with 60-day WORM locks; and **AI Agents** (Gemini CLI, Claude, Codex, custom orchestrators) calling `POST /mcp` as a deterministic financial fact-checker. |

---

## The Benchmark Proof: Infosys Q3 FY26 & Adversarial Stress Test

Kushim ships with a 1-click grounded benchmark corpus modeling **Infosys Limited (NSE: `INFY`) Q3 FY26** across four artifacts (Signed Board Financial Results PDF, SEBI XBRL XML Instance, Earnings Call Transcript, and Live NSE Market Telemetry):

```text
Statutory Reported Operating Margin (Page 1 P&L)
  ₹7,699.00 Cr  ÷  ₹41,911.00 Cr Revenue                      =  18.37%  [p. 1]

+ Documented Exceptional Item (Note 2.19.4 — New Labour Codes)
  + ₹1,289.00 Cr statutory gratuity & leave impact            =  +3.08%  [p. 5, Note 2.19.4]
────────────────────────────────────────────────────────────────────────────────────────────
= Verified Adjusted Operating Profit & Margin
  ₹8,988.00 Cr  ÷  ₹41,911.00 Cr Revenue                      =  21.45% / 21.2% Headline Bridge -> PASS (≤ 0.50% ceiling)
```

### Adversarial Claim Rejection (`23.0%` Stress Test)
When an ungrounded headline or prompt claims a **`23.0%`** adjusted operating margin on the same filing:
1. **Gate 1 (`decimal.js`)** computes required adjusted operating profit: `0.230 × ₹41,911.00 Cr = ₹9,639.53 Cr`.
2. Compares against verified adjusted operating profit (`₹8,823.36 Cr` / `21.05%`–`21.21%` documented band) or bridge baseline.
3. Deterministically stamps **`FLAG_VARIANCE`** with the exact **`+₹816.17 Cr` implied profit gap** and blocks any `PASS` attestation.

### Corporate (Ind AS / IFRS) & Banking/NBFC (RBI) P&L Support
Custom PDF uploads support both standard corporate filings (`Revenue from Operations`, `Operating Profit`) and Indian Banking/NBFC formats such as **HDFC Bank** or **ICICI Bank** (`Total Income`, `Operating Profit before Provisions & Contingencies`). When no exceptional footnote or earnings call transcript is uploaded, Gate 1 cleanly sets adjustments to `₹0.00 Cr` and verifies directly against the statutory PDF baseline.

---

## 5-Stage Dual-Gate Architecture

```mermaid
flowchart LR
    subgraph S1["Stage 01 · Structural Intake"]
        A1["PDF Page Indexer (unpdf)\nMap<pageNumber, pageText>"]
        A2["XBRL Parser (fast-xml-parser)\nTag · Unit · Decimals"]
        A3["SEBI Reg 2(1)(u) Policy Filter\nBlocks Buy/Sell/Target Prompts"]
    end

    subgraph S2["Stage 02 · 4-Way Parallel Fan-Out"]
        B1["Worker A · Core P&L\n(gemini-4-hydrogen)"]
        B2["Worker B · Footnotes & RPT\n(gemini-4-hydrogen)"]
        B3["Worker C · Call Claims\n(gemini-4-hydrogen)"]
        B4["Worker D · Live NSE Telemetry\n(20s AbortController SLA)"]
    end

    subgraph S3["Stage 03 · Deterministic Dual-Gate"]
        C1["Gate 1 · Fixed-Point Math\ndecimal.js (28 digits, HALF_UP)"]
        C2["Gate 2 · Statutory Validator\n7 SEBI / Ind AS / MCA / SA 230 Rules"]
    end

    subgraph S4["Stage 04 · Grounded Synthesis"]
        D1["Audit Memo Synthesizer\n(gemini-4-carbon)"]
        D2["Regex Citation Gate\nValidates [p. X] & Note X.X"]
    end

    subgraph S5["Stage 05 · Auditable Deliverables"]
        E1["4-Tab Live-Formula .xlsx\n(exceljs + SHA-256 Digest)"]
        E2["Streamable HTTP MCP\nPOST /mcp JSON-RPC 2.0"]
        E3["Optional SA 230 WORM Lock\nFirebase Firestore + ICAI UDIN"]
    end

    S1 --> S2 --> S3 --> S4 --> S5
```

---

## Deep Dive: The Dual Gates

### Gate 1 · Fixed-Point Decimal Engine (`/server/gate1Decimal.ts`)
* **Zero IEEE-754 Floating-Point Drift:** Configured with `Decimal.set({ precision: 28, rounding: Decimal.ROUND_HALF_UP })`.
* **Defensive Financial Sanitizer:** Strips currency formatting (`₹`, `,`, `%`, `Cr`, accounting parentheses `(1,289.00) → -1289.00`) and safely handles absent optional disclosures (`null`, `"-"`, `"Nil"`, `"N/A"`) without silent coercion errors.
* **Unit Normalization:** Converts seamlessly across **Absolute ₹**, **₹ Lakh (`10^5`)**, and **₹ Crore (`10^7`)**.
* **Valuation Cross-Check:** Pairs live NSE Last Traded Price (LTP) against audited annualized EPS to compute both **Statutory Reported P/E** and **Verified Adjusted P/E** alongside sector index benchmarks.

### Gate 2 · Versioned Indian Statutory Rulebook (7 Mandates) (`/server/gate2Statutory.ts`)

Every rule produces a deterministic `PASS`, `FAIL`, or `NOT_APPLICABLE` verdict, cites the governing circular verbatim, and outputs a ready-to-insert remediation draft note:

| Rule ID | Framework | Regulatory Circular / Precedent | What Gate 2 Verifies in Code |
| :--- | :--- | :--- | :--- |
| `SEBI-LODR-33-3E` | SEBI LODR | Reg 33(3)(e) & BSE FAQ (Nov 18, 2025) | Verifies mandatory Q4 balancing-figure disclosure note and checks `Audited FY − Published YTD Q3 == Q4` in `decimal.js`. |
| `SEBI-IF-AE` | SEBI LODR | SEBI Circular `CIR/P/2024/185` (Dec 31, 2024) | Pre-flight check for Integrated Filing (Financial) Parts A–E + Independent Auditor Limited Review Report (prevents ₹5,000/day SOP fine). |
| `SEBI-XBRL-PARITY` | SEBI / BSE | BSE XBRL Utility Guide & FAQ (Nov 18, 2025) | Cell-level casting and rounding tie-out across Signed Board PDF, XBRL XML tags, Press Release, and Investor Deck (`≤ ₹0.01 Cr` tolerance). |
| `INDAS-24-RPT` | Ind AS | Ind AS 24 Para 18 & 24; NFRA 2026 Precedent | Flags netted Related Party financing; requires gross disbursements, gross repayments, and arm's-length benchmark attestation. |
| `INDAS-108-SEG` | Ind AS | Ind AS 108 Para 28; ICAI QRB 2024–25 | Reconciles sum of reportable operating segments (`SegmentRevenueTotal`) strictly to Consolidated Entity Revenue. |
| `MCA-V3-ABS-INR` | MCA Sch III | MCA V3 AOC-4 XBRL Rule 3 | Rejects Lakh/Crore rounded monetary XBRL tags; enforces exact integer absolute-rupee precision (`decimals="0"`). |
| `SA230-WORM-LOCK` | ICAI SA 230 | SA 230 Para 16 & ICAI UDIN Guidelines | Tracks 60-day immutable working-paper archival seal with Preparer, Reviewer/Partner, and 18-character ICAI UDIN. |

---

## Streamable HTTP MCP Server (`POST /mcp`)

Kushim implements the official `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`) at `POST /mcp`, supporting stateless JSON-RPC 2.0 `initialize`, `tools/list`, `tools/call`, `resources/list`, and `resources/read` with zero authentication friction.

### Exposed MCP Tools (4)

| Tool Name | Purpose | Key Parameters |
| :--- | :--- | :--- |
| `reconcile_filing` | Runs the complete 5-stage pipeline (4-way extraction + live NSE + Gate 1 + Gate 2 + citation-gated memo). | `ticker`, `quarter`, `quarter_type`, `use_infosys_benchmark`, `filing_text?`, `call_text?`, `xbrl_xml?`, `tolerance_pct` |
| `verify_financial_claim` | Tests any single management or agent headline claim in `decimal.js` outside the LLM; returns `PASS` or `FLAG_VARIANCE` + ₹ Cr profit gap. | `claim_text`, `claimed_metric`, `claimed_value`, `filing_id?`, `tolerance_pct` |
| `validate_statutory_compliance` | Executes Gate 2 across the 7-rule SEBI / Ind AS / MCA / SA 230 rulebook and returns XBRL parity diffs + draft fix notes. | `filing_id?`, `framework` (`ALL` \| `SEBI_LODR` \| `IND_AS` \| `MCA_SCH_III`), `quarter_type` |
| `export_verified_workbook` | Builds the 4-tab live-formula `.xlsx` workbook and returns download URI + cryptographic SHA-256 checksum. | `audit_run_id?`, `template` (`standard_4tab` \| `ca_workpaper`) |

### Exposed MCP Resources (3)
* `audit://{id}/citations` — Coordinate-indexed facts (`[p. X]`, `Note X.X`) and post-generation citation gate summary (`application/json`).
* `audit://{id}/compliance_diff` — Full Gate 2 statutory matrix and PDF-vs-XBRL cell parity rows (`application/json`).
* `audit://{id}/workbook.xlsx` — Base64-encoded 4-tab live-formula Excel workbook (`application/vnd.openxmlformats-officedocument.spreadsheetml.sheet`).

### Connect Any MCP Client (Gemini CLI / Claude / Cursor)

```json
{
  "mcpServers": {
    "kushim-financial-verifier": {
      "httpUrl": "http://localhost:3000/mcp"
    }
  }
}
```

### Direct JSON-RPC 2.0 `curl` Example

```bash
curl -s -X POST http://localhost:3000/mcp \
  -H "Content-Type: application/json" \
  -H "Accept: application/json, text/event-stream" \
  -d '{
    "jsonrpc": "2.0",
    "id": 1,
    "method": "tools/call",
    "params": {
      "name": "verify_financial_claim",
      "arguments": {
        "claimed_metric": "Adjusted Operating Margin",
        "claimed_value": "23.0",
        "claim_text": "Headline claims 23.0% adjusted operating margin for Q3 FY26.",
        "tolerance_pct": 0.5
      }
    }
  }'
```

---

## Auditable Deliverables & Zero-Login Architecture

Kushim operates in **Zero-Login Mode** by default: visitors, judges, and automated MCP agents can run custom PDF/XBRL verifications, stress-test adversarial claims, inspect Gate 2 statutory diffs, and download all deliverables immediately. **Google Sign-In + Firebase Firestore** is strictly optional and used solely to persist cloud working papers and seal the **60-day immutable SA 230 WORM Lock**.

### 4-Tab Live-Formula Excel Workbook (`.xlsx`)
Generated via `exceljs` (`/server/workbookExporter.ts`). Every calculated cell embeds **both** the live Excel formula (`=B6/B5`, `=B6+B7`, `=B11/B12`) **and** the `decimal.js`-computed cached result—so numbers render immediately in QuickLook/Sheets previewers and recalculate live in desktop Excel:
1. **`Executive_Summary`** — Audit metadata, Gate 1 & Gate 2 scorecard, statutory-to-adjusted margin bridge, and SHA-256 integrity stamp.
2. **`Reconciled_Statements`** — Multi-source P&L tie-out (`Board PDF` vs `XBRL XML` vs `Variance`) with explicit `Formula: ...` audit trail column.
3. **`Market_Valuation`** — Live NSE LTP, 52-week range, peer benchmarks, and live-formula Statutory vs. Adjusted P/E multiples.
4. **`Evidence_Ledger`** — Every extracted fact mapped to its exact `[p. X]` page coordinate, footnote citation, and Gate 2 circular verdict.

---

## REST API Reference

| Method & Path | Description |
| :--- | :--- |
| `GET /api/health` | Service status, active session run count, MCP endpoint discovery, and Gemini key status. |
| `POST /api/audits/run` | Multipart (`filing_pdf`, `xbrl_xml_file`, `call_file`) or JSON benchmark execution of the 5-stage Dual-Gate pipeline. |
| `GET /api/audits` | Lists active verification runs in the current server session. |
| `GET /api/audits/:id` | Returns the complete `AuditRunResult` JSON ledger for a run. |
| `POST /api/audits/:id/verify-claim` | Runs Gate 1 deterministic fixed-point verification against any custom or adversarial percentage/crore claim. |
| `GET /api/audits/:id/export-workbook` | Streams the 4-tab live-formula `.xlsx` binary (`template=standard_4tab` or `ca_workpaper`) with `X-Kushim-SHA256` header. |
| `POST /api/audits/:id/lock-sync` | Syncs a sealed Firestore SA 230 WORM lock + ICAI UDIN back into active Gate 2 compliance state. |
| `GET /api/nse/telemetry/:ticker` | Live NSE market quote, 52-week range, sector P/E, and peer returns (20s timeout SLA). |
| `GET /api/nse/search?q=...` | Live NSE equity symbol lookup. |
| `POST /mcp` | Stateless Streamable HTTP MCP endpoint (JSON-RPC 2.0). |

---

## Project Structure

```text
├── server.ts                         # Express + Vite full-stack entry point (Port 3000)
├── server/
│   ├── auditOrchestrator.ts          # 5-stage Dual-Gate pipeline coordinator & run cache
│   ├── parsers.ts                    # PDF page-map indexer (unpdf), XBRL parser, SEBI Reg 2(1)(u) filter & citation gate
│   ├── geminiPipeline.ts             # 3x gemini-4-hydrogen structured extractors + gemini-4-carbon memo synthesizer
│   ├── nseMcpClient.ts               # Live NSE market telemetry worker (20s AbortController timeout)
│   ├── gate1Decimal.ts               # Fixed-point decimal.js engine (sanitization, bridges, claim verifier, P/E)
│   ├── gate2Statutory.ts             # Versioned 7-rule SEBI / Ind AS / MCA V3 / SA 230 validator
│   ├── workbookExporter.ts           # 4-tab live-formula exceljs generator + SHA-256 checksum
│   ├── mcpServer.ts                  # @modelcontextprotocol/sdk Streamable HTTP server (4 tools, 3 resources)
│   └── infosysCorpus.ts              # Grounded Infosys Q3 FY26 4-artifact benchmark corpus
├── src/
│   ├── App.tsx                       # Route switch (/ Editorial Landing Page <-> /workspace Verification Shell)
│   ├── components/
│   │   ├── LandingPage.tsx           # Motion-designed Editorial Ledger landing page & interactive Dual-Gate preview
│   │   ├── IntakeAndLiveProof.tsx    # Upload-first verification intake (PDF/XBRL/Transcript) & 1-click INFY sample
│   │   ├── ReconciliationWorkspace.tsx # Statutory-to-adjusted bridge, NSE valuation card & adversarial claim tester
│   │   ├── StatutoryComplianceMatrix.tsx # Gate 2 7-rule scorecard, XBRL parity table & verbatim fix notes
│   │   ├── AuditMemoViewer.tsx       # Citation-verified institutional audit memo & run telemetry
│   │   ├── SA230ArchivePanel.tsx     # .xlsx/.md/.json exports & optional Firestore 60-day SA 230 WORM lock
│   │   └── McpInspectorPanel.tsx     # Live interactive JSON-RPC 2.0 POST /mcp console
│   ├── lib/firebase.ts               # Optional Google Auth & Firestore WORM archival client
│   └── types/kushim.ts               # Shared end-to-end TypeScript contracts
├── firestore.rules                   # Immutable 60-day WORM security rules & append-only justifications
└── firebase-blueprint.json           # Firestore collection schema specification
```

---

## Tech Stack

* **Frontend:** React 19, TypeScript, Tailwind CSS v4, Framer Motion (spring physics & tabular counters), Lucide React, React Markdown (`remark-gfm`).
* **Typography & Aesthetic:** *Crisp Light Editorial Ledger* (`#FAFAF8` paper, `#141619` ink, `#1B3B6F` cobalt) set in **Fraunces** (display serif), **Plus Jakarta Sans** (UI), and **IBM Plex Mono** (`tabular-nums` financial figures).
* **Backend & Verification:** Node.js, Express, `decimal.js` (28-digit fixed-point arithmetic), `unpdf` (page-indexed PDF extraction), `fast-xml-parser` (SEBI/MCA XBRL XML), `exceljs` (live-formula `.xlsx` generation), `zod`.
* **AI & Protocol:** `@google/genai` (`ai.interactions.create` with `gemini-4-hydrogen` & `gemini-4-carbon`), `@modelcontextprotocol/sdk` (`StreamableHTTPServerTransport`).
* **Archival Persistence (Optional):** Firebase Authentication (Google Sign-In) & Cloud Firestore enforcing 60-day ICAI SA 230 WORM immutability.

---

## Quickstart

### 1. Prerequisites
* **Node.js** `>= 20.x`
* A **`GEMINI_API_KEY`** for live `gemini-4-hydrogen` extraction and `gemini-4-carbon` memo synthesis.

### 2. Install & Configure
```bash
npm install
cp .env.example .env
```

Edit `.env` and set your key:
```dotenv
GEMINI_API_KEY="your_gemini_api_key_here"
APP_URL="http://localhost:3000"
```

### 3. Run in Development
```bash
npm run dev
```
Open **`http://localhost:3000`** for the Editorial Ledger landing page, click **Open Workspace** for custom PDF/XBRL verification, or send JSON-RPC 2.0 requests directly to **`http://localhost:3000/mcp`**.

### 4. Typecheck & Production Build
```bash
npm run lint     # tsc --noEmit full-stack type verification
npm run build    # Vite production bundle -> dist/
npm start        # Production Express + static bundle + POST /mcp server
```

---

## Regulatory & Non-Advisory Boundary

Kushim operates strictly as a **deterministic financial verification, reconciliation, and statutory pre-filing compliance utility**. In compliance with **SEBI (Research Analysts) Regulations, 2014 — Regulation 2(1)(u)**, Kushim enforces a hard input and output policy boundary: it never issues buy/sell/hold recommendations, price targets, or investment advice, and deterministically blocks advisory prompts at Stage 01 intake.
