"use client";
import { useEffect, useState } from "react";
import { readOnlyClient } from "../lib/solana";
import { loadMyParties, type PartyRef } from "../lib/registry";
import { fmtCountdown, fmtPct } from "../lib/format";
import { fetchMarkets, marketState } from "../lib/pm-amm-helpers";

type DemoParty = {
  kind: "market" | "vault" | "bet" | "group";
  id: number;
  name: string;
  label: string;
  marketId?: number;
};

/**
 * Seeded judge-facing examples. The home page deliberately reads only these
 * known market PDAs in one batched call instead of scanning every pm-AMM
 * market account on devnet.
 */
const DEMO_PARTIES: DemoParty[] = [
  {
    kind: "market",
    id: 54756521317439,
    name: "Will BTC top $200k by Dec 31?",
    label: "⚡ Instant Market",
    marketId: 54756521317439,
  },
  {
    kind: "vault",
    id: 276664887755615,
    name: "Will SOL pass $300 in 7 days?",
    label: "🎉 Crowd Vault",
    marketId: 101427471786799,
  },
  {
    kind: "bet",
    id: 71128124492474,
    name: "Lakers win tonight?",
    label: "⚔️ 1v1 Bet",
    marketId: 231429796908274,
  },
  {
    kind: "group",
    id: 267174736523680,
    name: "Who wins the weekend?",
    label: "🏆 Group",
  },
];

type DemoState = DemoParty & {
  price?: number;
  secs?: number;
  expired?: boolean;
};

/** My parties (this browser's registry) + seeded demo parties. */
export default function PartyLists() {
  const [mine, setMine] = useState<PartyRef[]>([]);
  const [demos, setDemos] = useState<DemoState[]>(DEMO_PARTIES);
  const [note, setNote] = useState("");

  useEffect(() => {
    setMine(loadMyParties());
    (async () => {
      try {
        const client = readOnlyClient();
        const withMarkets = DEMO_PARTIES.filter((p) => p.marketId);
        const markets = await fetchMarkets(
          client,
          withMarkets.map((p) => client.marketPda(p.marketId!)),
        );
        const now = Math.floor(Date.now() / 1000);
        const byPartyId = new Map<number, Partial<DemoState>>();

        withMarkets.forEach((party, index) => {
          const market = markets[index];
          if (!market) return;
          const endTs = market.endTs.toNumber();
          byPartyId.set(party.id, {
            price: marketState(market).price,
            secs: Math.max(endTs - now, 0),
            expired: endTs <= now,
          });
        });

        setDemos(DEMO_PARTIES.map((party) => ({ ...party, ...byPartyId.get(party.id) })));
      } catch {
        setNote("Could not refresh demo prices right now. The seeded party links below still open directly.");
      }
    })();
  }, []);

  return (
    <div>
      <h2>My parties</h2>
      {mine.length === 0 ? (
        <p className="muted">Nothing yet — create your first party above. Parties you create are bookmarked here, in this browser only.</p>
      ) : (
        <div className="grid">
          {mine.map((p) => (
            <a key={`${p.kind}-${p.id}`} href={`/${p.kind}/${p.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
              <span className="tag">{p.kind === "vault" ? "🎉 Crowd Vault" : p.kind === "bet" ? "⚔️ 1v1 Bet" : p.kind === "group" ? "🏆 Group Vault" : "⚡ Market"}</span>
              <h3>{p.name}</h3>
              <p className="muted small">#{p.id} · {new Date(p.createdAt).toLocaleString()}</p>
            </a>
          ))}
        </div>
      )}

      <h2>Seeded demo parties</h2>
      {note && <p className="muted small">{note}</p>}
      <div className="grid">
        {demos.map((party) => (
          <a key={`${party.kind}-${party.id}`} href={`/${party.kind}/${party.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
            <span className="tag">{party.label}</span>
            <h3>{party.name}</h3>
            {party.price !== undefined && party.secs !== undefined ? (
              <p>YES <strong>{fmtPct(party.price)}</strong> · {party.expired ? "expired" : fmtCountdown(party.secs)}</p>
            ) : (
              <p className="muted">Open the seeded party</p>
            )}
            <p className="muted small">#{party.id}</p>
          </a>
        ))}
      </div>
      <p className="muted small">These are seeded devnet examples, read by known PDA in one batched RPC call. Parties you create appear under “My parties” or open from their shared link.</p>
    </div>
  );
}
