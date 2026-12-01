"use client";
import { useEffect, useState } from "react";
import { readOnlyClient } from "../lib/solana";
import { loadMyParties, type PartyRef } from "../lib/registry";
import { decodeName, fmtCountdown, fmtPct } from "../lib/format";
import { marketState } from "../lib/pm-amm-helpers";

/** My parties (this browser's registry) + recent live markets on devnet. */
export default function PartyLists() {
  const [mine, setMine] = useState<PartyRef[]>([]);
  const [recent, setRecent] = useState<{ id: number; name: string; price: number; secs: number }[]>([]);
  const [note, setNote] = useState("");

  useEffect(() => {
    setMine(loadMyParties());
    (async () => {
      try {
        const client = readOnlyClient();
        const all = await client.fetchAllMarkets(443);
        const now = Math.floor(Date.now() / 1000);
        const live = all
          .filter((m) => m && m.account.endTs.toNumber() > now)
          .map((m) => ({ m: m!.account, id: Number(m!.account.marketId) }))
          .sort((a, b) => b.id - a.id)
          .slice(0, 8)
          .map(({ m, id }) => ({
            id,
            name: decodeName(m.name as unknown as number[]) || `Market #${id}`,
            price: marketState(m as never).price,
            secs: Math.max(m.endTs.toNumber() - now, 0),
          }));
        setRecent(live);
      } catch {
        setNote("Could not list devnet markets right now (public RPC rate-limits). Your parties still work — open one from your list or a shared link.");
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

      <h2>Live on devnet right now</h2>
      {note && <p className="muted small">{note}</p>}
      {recent.length === 0 ? (
        <p className="muted">No live markets found in this read — devnet is shared with other builders&apos; test markets, and the public RPC rate-limits. Try refreshing in 15 seconds.</p>
      ) : (
        <div className="grid">
          {recent.map((m) => (
            <a key={m.id} href={`/market/${m.id}`} className="card" style={{ textDecoration: "none", color: "inherit" }}>
              <h3>{m.name}</h3>
              <p>YES <strong>{fmtPct(m.price)}</strong> · {fmtCountdown(m.secs)}</p>
              <p className="muted small">Market #{m.id}</p>
            </a>
          ))}
        </div>
      )}
      <p className="muted small">Devnet is a shared sandbox: this list includes other builders&apos; test markets. PartyMarkets parties are the ones in “My parties” or opened from a shared link.</p>
    </div>
  );
}
