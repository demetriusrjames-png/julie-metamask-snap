# Julie Security — MetaMask transaction insight

Pre-trade contract risk insight for MetaMask, built and operated by
**Julie Security Network** (https://juliesecuritynetwork.com).
Affiliation disclosure: verdicts come from Julie's audit service, not from
MetaMask. MetaMask does not endorse this Snap, and allowlisting (if granted)
is not an endorsement or a safety guarantee.

When you are about to sign a contract interaction, this Snap asks Julie's
public audit endpoint about the contract you are calling and shows, inside
MetaMask's confirmation screen, **two separate things**:

1. **Certification / quarantine status** — Julie policy is
   *quarantine-until-certified* for newly created tokens. Quarantined /
   uncertified means "not certified yet"; it is a caution status and is
   **not, by itself, proof of a scam**.
2. **Technical risk** — a 0–100 contract-behaviour score (honeypot /
   backdoor style risk). Bands: 0–34 proceed, 35–69 warn, 70–100 block.
   This says nothing about price or legitimacy.

A `BLOCK` verdict (or a quarantined contract) is returned with
`severity: critical`. Nothing here can stop, sign, or submit your
transaction — you always decide.

## Permissions (minimal, by design)

| Permission | Why |
|---|---|
| `endowment:transaction-insight` | Receive the unsigned transaction payload read-only and show the insight. `allowTransactionOrigin` is **not** requested. |
| `endowment:network-access` | One read-only `GET https://juliesecuritynetwork.com/api/audit?contract=…&chain=…` per contract interaction. |

No other permissions. In particular **no key-management APIs**
(`snap_getBip32Entropy`, `snap_getBip44Entropy`, `snap_getEntropy`,
`snap_getBip32PublicKey`, `snap_manageAccounts`), no Ethereum provider, no
state, no dialogs, no cron. The Snap never sees keys or seed phrases, never
signs, and **never pays**: there is no autopay and no wallet connection.

## Pricing

Julie's audit pricing is **10 free checks per day per caller** (shared
bot/web/MCP quota), **then $0.01 per check**. This Snap only ever makes the
free call. If your free checks are used up, Julie returns HTTP 402 and the
insight says so plainly, tells you the contract was **not** audited, and
fails closed (treat as unverified / quarantined until certified). It will
not pay the $0.01 for you. Paid checks and the $4.99/24h pass live at
https://juliesecuritynetwork.com — buying one is a separate, manual step
outside MetaMask.

Plain transfers (no call data) and unsupported chains are answered locally
without any network call, so they never consume a free check.

## Known limitation (read this)

The audited address is the contract the transaction **calls** (`to`). When
you swap through a DEX router, that is the router, not the token. Addresses
embedded in the call data are listed in the insight as *not audited* so you
can check the actual token at https://juliesecuritynetwork.com before
signing. Auditing every embedded address automatically would burn several
free checks per transaction, so v0.1.0 deliberately does not do it.

## Privacy

Per contract interaction, the Snap sends only the called contract address
and chain name to juliesecuritynetwork.com. It does not send your account
address, transaction value, or call data. Julie necessarily sees the
requesting IP (that is how the per-caller free quota works).

## Develop

```bash
npm install
npm run typecheck
npm test          # 11 mocked-fetch unit tests, no network
npm run build     # mm-snap build -> dist/bundle.js, fixes manifest shasum
npm run manifest  # validate manifest
npm run serve     # serve locally for MetaMask Flask testing (port 8080)
```

`@metamask/snaps-sdk` is pinned to `13.0.1`: at build time (2027-01-01)
SDK 13.1.0 set a `platformVersion` above production MetaMask's maximum
supported version (13.0.1), per the `mm-snap` build warning. Re-check before
publishing; bump only when production MetaMask supports it.

Source layout: `src/index.ts` (handler + rendering), `src/julie.ts` (pure
verdict/quota/fail-closed logic), `test/index.test.ts` (mocked fetch).

## Status

Not published, not submitted. See `SUBMISSION.md` for the exact npm +
allowlist steps and what still needs a human decision.
