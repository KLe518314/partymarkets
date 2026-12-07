import CreateParty from "../components/CreateParty";
import PartyLists from "../components/PartyLists";

export default function Home() {
  return (
    <div>
      <h1>One sentence. One party.<br />Your friends fund it. 🎲</h1>
      <p>
        PartyMarkets lets anyone with a group chat open a prediction market — no exchange account,
        no liquidity to beg for, no trading terminal. Your friends commit play money together,
        the market launches when the target is met, and the committers become its liquidity
        providers. Built on the pm-AMM on Solana devnet.
      </p>
      <p>
        <span className="tag">Not a trading terminal</span>
        <span className="tag">pm-AMM is the core, not a side feature</span>
        <span className="tag">$0 real money — devnet only</span>
      </p>

      <CreateParty />
      <PartyLists />

      <h2>How a party works</h2>
      <div className="card">
        <p><strong>1. Say it.</strong> Type one sentence — “Will BTC top $200k by Dec 31?” The Market Agent parses the event, expiry and odds, and labels everything it defaulted.</p>
        <p><strong>2. Fund it together.</strong> Share the link. Friends commit mUSDC to the Commitment Vault. Hit the target and the market launches — committers become LPs and share the creator half of the 2% swap fee. Miss it and everyone is refunded.</p>
        <p><strong>3. Trade it.</strong> YES/NO tokens trade on the pm-AMM curve — the Paradigm uniform AMM, built for outcome tokens that get more volatile near 50% and near expiry. A constant-product pool would bleed LPs unevenly; the pm-AMM doesn&apos;t.</p>
        <p><strong>4. Settle it.</strong> The creator resolves after expiry with a public source link. Winners claim 1 mUSDC per winning token. In a 1v1 Bet, the winner takes the pot.</p>
      </div>

      <h2>Why the pm-AMM — and not an order book, LMSR or constant-product AMM</h2>
      <div className="card">
        <p>
          Outcome tokens are not normal assets: a YES token pays $1 or $0, so its volatility explodes
          near 50% and near expiry. An order book needs market makers who won&apos;t show up for a
          friends&apos; party. LMSR and constant-product AMMs provide liquidity badly matched to that
          behaviour — LPs bleed unevenly and are nearly guaranteed to lose everything at expiry.
          The pm-AMM (Moallemi &amp; Robinson, Paradigm 2024) is uniform: expected losses to arbitrage
          are a constant fraction of pool value at any price, and the dynamic version withdraws
          liquidity as expiry nears so LPs end with about half their wealth in expectation instead
          of zero. That is exactly what a small crowd-funded party needs: LPs who are your friends,
          not professionals, must not be guaranteed to lose everything.
        </p>
        <p>
          And the Commitment Vault is the pm-AMM&apos;s own answer to cold start: the crowd funds
          liquidity <em>before</em> the market exists. No other Solana prediction venue offers that
          as a primitive — Jupiter Forecast and Polymarket don&apos;t let a group chat bootstrap its
          own market this way. That&apos;s why the vault is our core, not a feature.
        </p>
      </div>

      <h2>What it is not</h2>
      <p className="muted">
        No leverage, no perpetuals, no order book, no new AMM. No real money: devnet mUSDC only.
        Resolution is manual today (the creator, with a public source; on-chain resolution is final) —
        an oracle adapter is the honest next step, listed in the README, not pretended to exist.
      </p>
    </div>
  );
}
