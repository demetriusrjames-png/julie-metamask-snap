import type { OnTransactionHandler } from '@metamask/snaps-sdk';
import { Box, Divider, Heading, Text } from '@metamask/snaps-sdk/jsx';
import {
  AUDIT_URL,
  chainNameFromCaip,
  embeddedAddresses,
  hasCallData,
  insightFromAudit,
  invalidInsight,
  isAddress,
  notContractCallInsight,
  quotaInsight,
  unsupportedChainInsight,
  unverifiedInsight,
  type Insight,
} from './julie';

type FetchFn = (url: string, init?: Record<string, unknown>) => Promise<{
  status: number;
  json: () => Promise<unknown>;
}>;

const TIMEOUT_MS = 8000;

function render(insight: Insight) {
  return {
    content: Box({
      children: [
        Heading({ children: insight.heading }),
        ...insight.lines.flatMap((line, index) =>
          index === insight.lines.length - 3
            ? [Divider({}), Text({ children: line, size: 'sm' })]
            : [Text({ children: line, size: index >= insight.lines.length - 3 ? 'sm' : 'md' })],
        ),
      ],
    }),
    ...(insight.severity ? { severity: insight.severity } : {}),
  };
}

async function fetchAudit(
  fetchFn: FetchFn,
  contract: string,
  chain: string,
): Promise<{ status: number; body: unknown }> {
  const url = `${AUDIT_URL}?contract=${encodeURIComponent(contract)}&chain=${encodeURIComponent(chain)}`;
  const response = await Promise.race([
    fetchFn(url, { method: 'GET', headers: { accept: 'application/json' } }),
    new Promise<never>((_resolve, reject) => {
      setTimeout(() => reject(new Error('timed out')), TIMEOUT_MS);
    }),
  ]);
  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    body = null;
  }
  return { status: response.status, body };
}

/**
 * Factory so tests can inject a mock fetch. The exported handler uses the
 * Snap sandbox global fetch (endowment:network-access). One read-only GET
 * per contract interaction; no keys, no signing, no payment, ever.
 */
export function createOnTransaction(
  fetchFn: FetchFn = (url, init) =>
    fetch(url, init as RequestInit) as ReturnType<FetchFn>,
): OnTransactionHandler {
  return async ({ transaction, chainId }) => {
    const to = (transaction as { to?: unknown })?.to;
    const from = (transaction as { from?: unknown })?.from;
    const data = (transaction as { data?: unknown })?.data;

    if (!isAddress(to)) return render(invalidInsight());
    if (!hasCallData(data)) return render(notContractCallInsight(to));

    const chain = chainNameFromCaip(chainId);
    if (!chain) return render(unsupportedChainInsight(chainId));

    const embedded = embeddedAddresses(
      data,
      [to, ...(isAddress(from) ? [from] : [])],
    );

    try {
      const { status, body } = await fetchAudit(fetchFn, to, chain);
      if (status === 402) return render(quotaInsight(to, chain));
      if (status < 200 || status >= 300) {
        return render(unverifiedInsight(to, chain, `Julie returned HTTP ${status}`));
      }
      return render(insightFromAudit(to, chain, body, embedded));
    } catch (error) {
      const reason =
        error instanceof Error && error.message === 'timed out'
          ? 'request timed out'
          : 'network error';
      return render(unverifiedInsight(to, chain, reason));
    }
  };
}

export const onTransaction: OnTransactionHandler = createOnTransaction();
