# PartyMarkets — one sentence opens a prediction market for your friends

> **Hackathon:** Solana Perps and Prediction Markets ($50,000) · submissions close **2026-12-08 16:00 ET / 2026-12-09 05:00 CST** · solo build by KLe518314
> **Status:** MVP built, `npm run build` green (2026-12-02). On-chain verification waits on devnet SOL — see “Current blocker” below.
> **Live demo:** _(Vercel URL goes here once deployed)_ · **Devnet only — play money, $0 real value.**

## What it is

PartyMarkets lets anyone with a group chat open a prediction market in one sentence:

1. **Say it.** “Will BTC top $200k by Dec 31?” The Market Agent parses the event, expiry, threshold and odds — and labels everything it defaulted.
2. **Fund it together.** Share the link. Friends commit mUSDC to a **Commitment Vault**. Hit the target and the market launches; the committers become its LPs and share the creator half of the 2% swap fee. Miss it and everyone is refunded 1:1.
3. **Or go 1v1.** A **Bet Vault** is a head-to-head: stakes set the odds, winner takes the pot, part of the pot becomes AMM liquidity others can trade.
4. **Trade it, settle it.** YES/NO trade on the pm-AMM curve. The creator resolves after expiry with a public source link; winners claim 1 mUSDC per winning token.

**Not a trading terminal.** No leverage, no perpetuals, no order book, no new AMM. Jupiter, Phoenix and Drift already own terminals — PartyMarkets owns the moment *before* trading exists: opening the market with your friends.

## Why the pm-AMM — and not an order book, LMSR or constant-product AMM

Outcome tokens are not normal assets: a YES token pays $1 or $0, so its volatility explodes near 50% and near expiry. An order book needs market makers who won't show up for a friends' party. LMSR and constant-product AMMs provide liquidity badly matched to that behaviour — LPs bleed unevenly and are nearly guaranteed to lose everything at expiry.

The pm-AMM (Moallemi & Robinson, Paradigm 2024) is uniform: expected losses to arbitrage are a constant fraction of pool value at any price, and the dynamic version withdraws liquidity as expiry nears, so LPs end with about half their wealth in expectation instead of zero. That is exactly what a small crowd-funded party needs: LPs who are your friends, not professionals, must not be guaranteed to lose everything.

And the Commitment Vault is the pm-AMM's own answer to cold start: the crowd funds liquidity *before* the market exists. No other Solana prediction venue offers that as a primitive — Jupiter Forecast and Polymarket don't let a group chat bootstrap its own market this way. **That is why the vault is our core, not a feature.** The app uses `createVault → vaultCommit → launchVaultMarket`, `createBetVault → betCommit → launchBetVault → resolveBetVault → settleBetVault → claimBet`, `createMarket`, `swap` (with the official `quoteSwap`/`minOutput` helpers — fee included, 1% slippage), `depositLiquidity`, `redeemPair`, `claimWinnings`, `claimCommitter` and `refundCommit`/`refundBet`. Nothing is mocked: every button is a real devnet transaction.

## How to try it (judges: 30 seconds)

1. Open the demo URL. You already have a wallet: a **burner wallet is created in your browser and funded automatically** (1,000 mUSDC). No extension, no devnet switch, no popups.
2. Pick an example — “Will BTC top $200k by Dec 31?” — pick **Crowd Vault**, hit **Create this party**.
3. Share the party link in any chat. Friends open it, get their own burner wallet, commit YES or NO.
4. When the target is met, anyone hits **Launch market**. Trade YES/NO, then the creator resolves and winners claim.

## Current blocker (honest)

- The pm-AMM faucet's **SOL reserve is dry** (`sol: 0, solSkipped: "reserve"`, verified 2026-12-02 for builder and player roles). New wallets get 1,000 mUSDC but 0 SOL, so they can't pay fees. The app therefore ships a **gas sponsor** (`/api/fund`, server-side builder key, 0.05 SOL per wallet per day, capped) — active once the builder wallet holds devnet SOL.
- The builder wallet is waiting on devnet SOL from `faucet.solana.com` (browser claim in progress). The seed script (`scripts/seed.cjs`) refuses to half-create parties until ≥0.2 SOL is present, then creates 1 instant market + 1 crowd vault + 1 bet vault + 1 multi-outcome group and launches the vaults.
- If you open the demo and the wallet shows 0 SOL, tap **Get gas** in the wallet bar; if the sponsor isn't configured yet, top up at `faucet.solana.com`.

## Tech

- Next.js 14 (App Router) + TypeScript, `npm run build` green.
- `@pm-amm/sdk` on Solana devnet. Program `GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`, mock USDC `3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ`.
- Burner wallet kit + `pm-amm-helpers.ts` copied from the official pm-AMM builder kit (`predict-pm-amm.dev`), storage key namespaced to `partymarkets-burner`.
- Market Agent: deterministic rule parser (`lib/parse.ts`, 7/7 cases verified) with every default labelled in the UI. Optional LLM polish in `/api/parse` runs only when `OPENROUTER_API_KEY` + `OPENROUTER_MODEL` are set; otherwise it honestly reports `llm: false`.
- Public devnet RPC rate-limits hard: reads are batched (`fetchMarkets`), polling is ≥15 s and pauses when the tab is hidden.

## Risks, stated plainly

- pm-AMM on mainnet is an unaudited proof of concept with centralised resolution and single-key upgrades. **PartyMarkets does not touch mainnet** and never will without an audit + a real oracle.
- Resolution today is manual (creator + public source + 7-day dispute window). An oracle adapter (Pyth/Switchboard for price markets) is the next step, not a claimed feature.
- Devnet is a shared sandbox: the “Live on devnet” list includes other builders' test markets; PartyMarkets parties are the ones in “My parties” or opened from a shared link.
- Traction numbers in the submission are real devnet numbers from the seed parties + the traction day (2026-12-06) — small, real, not farmed.

## Run it locally

```bash
cd partymarkets
npm install
npm run dev        # http://localhost:3000
npm run build && npm start
# seed demo parties (needs builder SOL — see scripts/seed.cjs)
WALLET=../verify/pm-amm-quickstart/devnet-wallet2.json node scripts/seed.cjs
```

## Repo layout

- `app/` — home, `/market/[id]`, `/vault/[id]`, `/bet/[id]`, `/api/fund` (gas sponsor), `/api/parse`
- `components/` — `CreateParty`, `PartyLists`, `BurnerBar`
- `lib/` — `solana.ts` (devnet constants), `parse.ts` (Market Agent), `burner.ts` / `useBurnerWallet.ts` / `pm-amm-helpers.ts` (official pm-AMM kit), `registry.ts`, `format.ts`
- `scripts/seed.cjs` — seeds the demo parties on devnet
- `../verify/` — pm-AMM quickstart verification, faucet probes (devnet wallets live here, never in this repo)
