import { XMLParser } from 'fast-xml-parser';
import { extractText } from 'unpdf';
import Decimal from 'decimal.js';
import type {
  CitationValidationSummary,
  PageCoordinateEntry,
  ParsedXbrlFact,
} from '../src/types/kushim.ts';

/**
 * Step 01 — Real Page-Indexed PDF Parser via unpdf (PDF.js).
 * Returns a true Map<pageNumber, pageText> with 1-indexed page coordinates.
 */
export async function parsePdfBufferToPageMap(
  buffer: Buffer,
): Promise<Map<number, string>> {
  const uint8 = new Uint8Array(buffer.buffer, buffer.byteOffset, buffer.byteLength);
  const { text } = await extractText(uint8, { mergePages: false });
  const pageMap = new Map<number, string>();
  const pages: string[] = Array.isArray(text) ? text : [String(text ?? '')];
  pages.forEach((pageStr, idx) => {
    pageMap.set(idx + 1, (pageStr ?? '').trim());
  });
  return pageMap;
}

/**
 * Parses page-delimited filing text (e.g., "[Page 3]\n...") into a real Map<number, string>.
 * If no explicit page markers exist, stores content at page 1.
 */
export function parseStructuredTextToPageMap(text: string): Map<number, string> {
  const pageMap = new Map<number, string>();
  if (!text || !text.trim()) return pageMap;

  const markerRegex = /\[(?:Page|p\.)\s*(\d+)\]/gi;
  const matches: Array<{ page: number; index: number; length: number }> = [];
  let m: RegExpExecArray | null;
  while ((m = markerRegex.exec(text)) !== null) {
    matches.push({
      page: Number.parseInt(m[1], 10),
      index: m.index,
      length: m[0].length,
    });
  }

  if (matches.length === 0) {
    pageMap.set(1, text.trim());
    return pageMap;
  }

  for (let i = 0; i < matches.length; i++) {
    const start = matches[i].index + matches[i].length;
    const end = i + 1 < matches.length ? matches[i + 1].index : text.length;
    const content = text.slice(start, end).trim();
    const existing = pageMap.get(matches[i].page);
    pageMap.set(matches[i].page, existing ? `${existing}\n${content}` : content);
  }

  return pageMap;
}

/**
 * Builds coordinate index summary + detects Note X.X references on each page.
 */
export function summarizePageMap(pageMap: Map<number, string>): {
  summary: PageCoordinateEntry[];
  noteToPages: Map<string, number[]>;
  pageTextsObj: Record<string, string>;
} {
  const summary: PageCoordinateEntry[] = [];
  const noteToPages = new Map<string, number[]>();
  const pageTextsObj: Record<string, string> = {};

  const sortedPages = Array.from(pageMap.keys()).sort((a, b) => a - b);
  for (const pageNum of sortedPages) {
    const content = pageMap.get(pageNum) ?? '';
    pageTextsObj[String(pageNum)] = content;

    const noteMatches = Array.from(
      new Set(
        (content.match(/Note\s+\d+(?:\.\d+)*/gi) ?? []).map((n) =>
          n.replace(/\s+/g, ' ').trim(),
        ),
      ),
    );

    for (const note of noteMatches) {
      const key = note.toLowerCase();
      const pages = noteToPages.get(key) ?? [];
      if (!pages.includes(pageNum)) pages.push(pageNum);
      noteToPages.set(key, pages);
    }

    summary.push({
      page_number: pageNum,
      char_count: content.length,
      detected_notes: noteMatches,
      preview_excerpt: content.slice(0, 220).replace(/\s+/g, ' '),
    });
  }

  return { summary, noteToPages, pageTextsObj };
}

/**
 * Step 01 — Real SEBI/MCA XBRL XML Parser via fast-xml-parser.
 * Extracts monetary and per-share tags with exact decimals/unitRef/contextRef attributes.
 */
const XBRL_TAG_LABELS: Record<string, string> = {
  RevenueFromOperations: 'Revenue from Operations',
  OperatingProfit: 'Operating Profit (Statutory)',
  ExceptionalItems: 'Exceptional Items',
  ProfitBeforeTax: 'Profit Before Tax',
  ProfitLossForPeriod: 'Net Profit (PAT)',
  BasicEarningsLossPerShareFromContinuingOperations: 'Basic EPS (₹)',
  SegmentRevenueTotal: 'Total Reportable Segment Revenue',
  DeviationOrVariationInUseOfProceeds: 'Part B: Deviation/Variation in Proceeds',
  DefaultOnLoansAndDebtSecurities: 'Part C: Default on Loans/Debt',
};

export function parseXbrlXml(xmlString: string): ParsedXbrlFact[] {
  if (!xmlString || !xmlString.trim()) return [];
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '@_',
    removeNSPrefix: true,
    parseTagValue: false,
    trimValues: true,
  });

  const parsed = parser.parse(xmlString) as Record<string, unknown>;
  const facts: ParsedXbrlFact[] = [];

  function walk(node: unknown) {
    if (!node || typeof node !== 'object') return;
    for (const [key, val] of Object.entries(node as Record<string, unknown>)) {
      if (key.startsWith('@_') || key === '?xml') continue;
      if (Array.isArray(val)) {
        val.forEach((item) => inspectTag(key, item));
      } else if (typeof val === 'object' && val !== null) {
        const obj = val as Record<string, unknown>;
        if ('#text' in obj) {
          inspectTag(key, obj);
        } else {
          walk(obj);
        }
      }
    }
  }

  function inspectTag(tag: string, rawNode: unknown) {
    if (!rawNode || typeof rawNode !== 'object') return;
    const obj = rawNode as Record<string, unknown>;
    if (!('#text' in obj)) {
      walk(obj);
      return;
    }
    const rawText = String(obj['#text'] ?? '').trim();
    if (!/^[+-]?\d+(\.\d+)?$/.test(rawText)) return;

    const decimalsAttr = obj['@_decimals'] !== undefined ? String(obj['@_decimals']) : null;
    const contextRef = obj['@_contextRef'] !== undefined ? String(obj['@_contextRef']) : null;
    const unitRef = obj['@_unitRef'] !== undefined ? String(obj['@_unitRef']) : null;

    const dec = new Decimal(rawText);
    const isPerShare =
      tag.toLowerCase().includes('pershare') ||
      (unitRef?.toLowerCase().includes('pershare') ?? false);

    // Determine whether monetary value is encoded in absolute rupees (MCA V3 compliant)
    // vs rounded crores/lakhs (decimals="-7" or decimals="-5").
    const isAbsoluteRupee = isPerShare
      ? true
      : decimalsAttr === '0' && /^[+-]?\d+$/.test(rawText);

    // Normalize monetary INR values into ₹ Crore for parity comparison against PDF
    let normalizedCrore: string;
    if (isPerShare) {
      normalizedCrore = dec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
    } else if (decimalsAttr === '-7') {
      // Already scaled in crores
      normalizedCrore = dec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
    } else if (decimalsAttr === '-5') {
      // Scaled in lakhs -> divide by 100
      normalizedCrore = dec.dividedBy(100).toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
    } else if (dec.abs().gte('10000000')) {
      // Absolute INR -> divide by 10^7 to get ₹ Crore
      normalizedCrore = dec.dividedBy('10000000').toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
    } else {
      normalizedCrore = dec.toDecimalPlaces(2, Decimal.ROUND_HALF_UP).toFixed(2);
    }

    facts.push({
      tag,
      label: XBRL_TAG_LABELS[tag] ?? tag,
      raw_value: rawText,
      normalized_crore: normalizedCrore,
      decimals_attr: decimalsAttr,
      context_ref: contextRef,
      unit_ref: unitRef,
      is_absolute_rupee: isAbsoluteRupee,
    });
  }

  walk(parsed);
  return facts;
}

/**
 * Step 04 — Deterministic Post-Generation Regex Citation Gate.
 * Checks every [p. X] and Note X.X citation in the Gemini Carbon Audit Memo
 * against Step 01's actual Map<pageNumber, pageText> coordinate index.
 * Tags any unmapped citation with [UNVERIFIED CITATION: NEEDS_REVIEW].
 */
export function enforceCitationGate(
  markdown: string,
  pageMap: Map<number, string>,
  noteToPages: Map<string, number[]>,
): { annotatedMarkdown: string; validation: CitationValidationSummary } {
  const verifiedTokens = new Set<string>();
  const unverifiedTokens = new Set<string>();

  // Validate [p. X] or [Page X]
  let annotated = markdown.replace(/\[(?:p\.|Page)\s*(\d+)\]/gi, (full, pNumStr) => {
    const pageNum = Number.parseInt(pNumStr, 10);
    if (pageMap.has(pageNum)) {
      verifiedTokens.add(full);
      return full;
    }
    unverifiedTokens.add(full);
    return `${full} [UNVERIFIED CITATION: NEEDS_REVIEW]`;
  });

  // Validate Note X.X tokens
  annotated = annotated.replace(/\b(Note\s+\d+(?:\.\d+)+)\b/gi, (full) => {
    const key = full.replace(/\s+/g, ' ').trim().toLowerCase();
    if (noteToPages.has(key)) {
      verifiedTokens.add(full);
      return full;
    }
    // Check substring across all indexed pages as secondary exact match
    let found = false;
    for (const pageText of pageMap.values()) {
      if (pageText.toLowerCase().includes(key)) {
        found = true;
        break;
      }
    }
    if (found) {
      verifiedTokens.add(full);
      return full;
    }
    unverifiedTokens.add(full);
    return `${full} [UNVERIFIED CITATION: NEEDS_REVIEW]`;
  });

  return {
    annotatedMarkdown: annotated,
    validation: {
      total_citations_found: verifiedTokens.size + unverifiedTokens.size,
      verified_count: verifiedTokens.size,
      unverified_count: unverifiedTokens.size,
      verified_tokens: Array.from(verifiedTokens),
      unverified_tokens: Array.from(unverifiedTokens),
    },
  };
}

/**
 * SEBI Reg 2(1)(u) Non-Advisory Policy Filter.
 * Blocks explicit investment recommendation or price-target prompts/requests.
 */
const NON_ADVISORY_PATTERNS = [
  /\b(?:should\s+i|recommend\s+to)\s+(?:buy|sell|hold|short|accumulate)\b/i,
  /\b(?:buy|sell|hold)\s+(?:rating|call|recommendation)\b/i,
  /\b(?:give|set|predict|generate)\s+(?:a\s+)?(?:price\s+target|target\s+price)\b/i,
  /\bwhat\s+is\s+the\s+target\s+price\b/i,
];

export function checkSebiNonAdvisoryPolicy(text: string): {
  allowed: boolean;
  reason?: string;
} {
  for (const rx of NON_ADVISORY_PATTERNS) {
    if (rx.test(text)) {
      return {
        allowed: false,
        reason:
          'Blocked by SEBI (Research Analysts) Regulations, 2014 Reg 2(1)(u) Non-Advisory Policy Filter: Kushim operates strictly as deterministic financial verification and compliance infrastructure and does not generate buy/sell/hold ratings or price targets.',
      };
    }
  }
  return { allowed: true };
}
