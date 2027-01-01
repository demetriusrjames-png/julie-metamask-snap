/**
 * Pure logic for the Julie Security transaction insight.
 * No wallet access, no keys, no signing, no payment: this module only
 * reads a transaction payload MetaMask hands it and (in index.ts) makes
 * one read-only GET to Julie's public audit endpoint.
 */

export const JULIE_BASE = 'https://juliesecuritynetwork.com';
export const AUDIT_URL = `${JULIE_BASE}/api/audit`;
export const PRICING_LINE =
  'Pricing: 10 free checks per day per caller (shared bot/web/MCP quota), then $0.01 per check. This insight never charges you and never pays automatically.';
export const AFFILIATION_LINE =
  'Built and operated by Julie Security Network (juliesecuritynetwork.com). Verdicts are Julie\u2019s, not MetaMask\u2019s; MetaMask does not endorse this insight.';
export const NO_KEYS_LINE =
  'Read-only: no wallet keys, no signing, no autopay. You decide whether to sign.';

/** CAIP-2 eip155 chain id -> Julie chain name (subset Julie audits). */
export const CHAIN_NAMES: Record<string, string> = {
  '1': 'ethereum',
  '10': 'optimism',
  '25': 'cronos',
  '56': 'bsc',
  '100': 'gnosis',
  '130': 'unichain',
  '137': 'polygon',
  '146': 'sonic',
  '250': 'fantom',
  '324': 'zksync',
  '480': 'world',
  '5000': 'mantle',
  '8453': 'base',
  '9745': 'plasma',
  '42161': 'arbitrum',
  '42220': 'celo',
  '43114': 'avalanche',
  '59144': 'linea',
  '80094': 'berachain',
  '81457': 'blast',
  '534352': 'scroll',
  '7777777': 'zora',
};

export type InsightKind =
  | 'block'
  | 'warn'
  | 'proceed'
  | 'quota'
  | 'unverified'
  | 'not-a-contract-call'
  | 'unsupported-chain'
  | 'invalid';

export type Insight = {
  kind: InsightKind;
  heading: string;
  lines: string[];
  severity?: 'critical';
};

const ADDRESS_RE = /^0x[0-9a-fA-F]{40}$/u;
const ZERO = '0x0000000000000000000000000000000000000000';

export function isAddress(value: unknown): value is string {
  return typeof value === 'string' && ADDRESS_RE.test(value);
}

export function chainNameFromCaip(chainId: unknown): string | null {
  if (typeof chainId !== 'string') return null;
  const match = /^eip155:([0-9]+)$/u.exec(chainId.trim());
  if (!match?.[1]) return null;
  return CHAIN_NAMES[match[1]] ?? null;
}

export function hasCallData(data: unknown): boolean {
  return typeof data === 'string' && data.length > 2 && data !== '0x';
}

/**
 * Addresses embedded in calldata (e.g. a token inside a swap call).
 * Heuristic only: 32-byte words whose top 12 bytes are zero.
 * These are listed for the user, NOT audited, to avoid burning quota.
 */
export function embeddedAddresses(
  data: unknown,
  exclude: string[],
  limit = 3,
): string[] {
  if (typeof data !== 'string' || !data.startsWith('0x')) return [];
  const excluded = new Set([...exclude.map((a) => a.toLowerCase()), ZERO]);
  const found: string[] = [];
  const body = data.slice(2);
  // Skip the 4-byte selector, then scan 32-byte words.
  for (let i = 8; i + 64 <= body.length && found.length < limit; i += 64) {
    const word = body.slice(i, i + 64);
    if (!/^0{24}[0-9a-fA-F]{40}$/u.test(word)) continue;
    const address = `0x${word.slice(24).toLowerCase()}`;
    if (excluded.has(address) || found.includes(address)) continue;
    found.push(address);
  }
  return found;
}

function footer(): string[] {
  return [PRICING_LINE, NO_KEYS_LINE, AFFILIATION_LINE];
}

export function notContractCallInsight(to: string): Insight {
  return {
    kind: 'not-a-contract-call',
    heading: 'Julie Security: nothing to audit',
    lines: [
      `This looks like a plain transfer to ${to} with no contract call data, so no Julie audit was run and no free check was used.`,
      'Julie audits token/contract risk. Double-check the recipient address yourself before signing.',
      ...footer(),
    ],
  };
}

export function unsupportedChainInsight(chainId: unknown): Insight {
  return {
    kind: 'unsupported-chain',
    heading: 'Julie Security: chain not checked',
    lines: [
      `Julie does not audit chain ${String(chainId)} in this insight, so this contract is unverified here. No free check was used.`,
      'Quarantine-until-certified: treat an uncertified, unchecked contract as quarantined until it is certified. That is a caution status, not proof of a scam.',
      `Check supported chains at ${JULIE_BASE}.`,
      ...footer(),
    ],
  };
}

export function invalidInsight(): Insight {
  return {
    kind: 'invalid',
    heading: 'Julie Security: could not check',
    lines: [
      'No valid contract address was found in this transaction, so nothing was audited and no free check was used.',
      'Treat the counterparty as unverified (quarantine-until-certified) and check it at ' +
        `${JULIE_BASE} before signing.`,
      ...footer(),
    ],
  };
}

export function quotaInsight(contract: string, chain: string): Insight {
  return {
    kind: 'quota',
    heading: 'Julie Security: free checks used up',
    lines: [
      `Your 10 free checks for today are used up, so ${contract} on ${chain} was NOT audited. This insight will not pay the $0.01 for you and has no autopay.`,
      'Fail closed: treat this contract as unverified / quarantined until certified. Uncertified is not proof of a scam, but it is not a pass either.',
      `Options: wait for the daily reset, run a paid check yourself at ${JULIE_BASE} ($0.01 per check, or a $4.99/24h pass), or do not sign.`,
      ...footer(),
    ],
  };
}

export function unverifiedInsight(
  contract: string,
  chain: string,
  reason: string,
): Insight {
  return {
    kind: 'unverified',
    heading: 'Julie Security: could not verify',
    lines: [
      `Julie could not verify ${contract} on ${chain} (${reason}). No verdict was returned, so do not treat this as safe.`,
      'Fail closed: quarantine-until-certified applies. Uncertified/unverified is a caution status, separate from technical risk, and is not by itself proof of a scam.',
      `Retry, or check manually at ${JULIE_BASE}, before signing.`,
      ...footer(),
    ],
  };
}

type AuditBody = Record<string, unknown>;

function asRecord(value: unknown): AuditBody {
  return value && typeof value === 'object' ? (value as AuditBody) : {};
}

function pickString(body: AuditBody, keys: string[]): string | null {
  for (const key of keys) {
    const value = body[key];
    if (typeof value === 'string' && value.trim()) return value.trim();
  }
  return null;
}

function pickNumber(body: AuditBody, keys: string[]): number | null {
  for (const key of keys) {
    const value = body[key];
    if (typeof value === 'number' && Number.isFinite(value)) return value;
    if (typeof value === 'string' && value.trim() !== '' && Number.isFinite(Number(value))) {
      return Number(value);
    }
  }
  return null;
}

function pickBool(body: AuditBody, keys: string[]): boolean | null {
  for (const key of keys) {
    if (typeof body[key] === 'boolean') return body[key] as boolean;
  }
  return null;
}

function flagLines(body: AuditBody): string[] {
  const raw = body.flags ?? body.warnings ?? body.reasons ?? body.evidence;
  if (!Array.isArray(raw)) return [];
  const flags = raw
    .map((item) => {
      if (typeof item === 'string') return item;
      const rec = asRecord(item);
      return pickString(rec, ['label', 'name', 'message', 'detail', 'code']) ?? '';
    })
    .filter(Boolean)
    .slice(0, 5);
  return flags.length ? [`Flags: ${flags.join('; ')}`] : [];
}

/**
 * Turn a Julie /api/audit JSON body into an insight.
 * Certification/quarantine status and technical risk are reported as two
 * separate lines on purpose: an uncertified contract is quarantined by
 * policy even if its technical score is low, and vice versa.
 */
export function insightFromAudit(
  contract: string,
  chain: string,
  rawBody: unknown,
  embedded: string[] = [],
): Insight {
  const body = asRecord(rawBody);
  const nested = asRecord(body.result ?? body.audit ?? body.data);
  const merged: AuditBody = { ...nested, ...body };

  const verdictRaw = (
    pickString(merged, ['verdict', 'decision', 'recommendation', 'status']) ?? ''
  ).toUpperCase();
  const score = pickNumber(merged, ['score', 'risk_score', 'riskScore', 'threat_index']);
  const quarantined = pickBool(merged, ['quarantined', 'is_quarantined', 'in_quarantine']);
  const certifiedBool = pickBool(merged, ['certified', 'is_certified']);
  const certStatus = pickString(merged, [
    'certification_status',
    'certification',
    'certificate_status',
  ]);

  const isBlock =
    ['BLOCK', 'UNSAFE', 'DANGER', 'HIGH_RISK', 'MALICIOUS', 'HONEYPOT'].includes(verdictRaw) ||
    (score !== null && score >= 70);
  const isWarn =
    !isBlock &&
    (['WARN', 'WARNING', 'CAUTION', 'MEDIUM_RISK', 'UNCERTIFIED'].includes(verdictRaw) ||
      (score !== null && score >= 35));
  const isProceed =
    !isBlock &&
    !isWarn &&
    (['PROCEED', 'SAFE', 'OK', 'LOW_RISK', 'PASS'].includes(verdictRaw) ||
      (score !== null && score < 35));

  if (!isBlock && !isWarn && !isProceed && quarantined === null) {
    return unverifiedInsight(contract, chain, 'unrecognised audit response');
  }

  const kind: InsightKind = isBlock ? 'block' : isWarn ? 'warn' : 'proceed';
  const heading =
    kind === 'block'
      ? 'Julie Security: BLOCK - do not sign'
      : kind === 'warn'
        ? 'Julie Security: WARN - uncertified / caution'
        : 'Julie Security: no block from Julie';

  const certLine =
    quarantined === true
      ? 'Certification status (separate from technical risk): QUARANTINED / uncertified. Julie policy is quarantine-until-certified for newly created tokens; quarantined means not certified, not automatically a proven scam.'
      : certifiedBool === true || (certStatus && /certified/iu.test(certStatus) && !/uncertified/iu.test(certStatus))
        ? `Certification status (separate from technical risk): certified${certStatus ? ` (${certStatus})` : ''}.`
        : quarantined === false
          ? 'Certification status (separate from technical risk): not in Julie quarantine. That alone is not a certification or a safety guarantee.'
          : 'Certification status (separate from technical risk): not returned by Julie, so treat as uncertified / quarantined until certified.';

  const riskLine =
    score !== null
      ? `Technical risk: ${score}/100${verdictRaw ? ` (verdict ${verdictRaw})` : ''}. Bands: 0-34 proceed, 35-69 warn, 70-100 block. This score is about contract behaviour (honeypot/backdoor style risk), not price or legitimacy.`
      : `Technical risk: verdict ${verdictRaw || 'not returned'} (no numeric score returned). This is about contract behaviour, not price or legitimacy.`;

  const actionLine =
    kind === 'block'
      ? 'Julie recommendation: do not sign this transaction.'
      : kind === 'warn'
        ? 'Julie recommendation: skip by default until certified, or verify independently before signing.'
        : 'Julie found no block for the contract below. That is not a guarantee of safety; still verify the token, amount, and recipient.';

  const lines = [
    `Contract checked: ${contract} on ${chain}. This is the contract this transaction calls; if you are swapping through a router, the token itself may be a different address (see below).`,
    certLine,
    riskLine,
    ...flagLines(merged),
    actionLine,
  ];

  if (embedded.length) {
    lines.push(
      `Also referenced in the call data (NOT audited here, to save your free checks): ${embedded.join(', ')}. Check the actual token address at ${JULIE_BASE} before signing.`,
    );
  }
  lines.push(...footer());

  return {
    kind,
    heading,
    lines,
    ...(kind === 'block' || quarantined === true ? { severity: 'critical' as const } : {}),
  };
}
