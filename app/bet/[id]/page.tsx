"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import type { BetVaultAccount } from "@pm-amm/sdk";
import { useBurnerWallet } from "../../../lib/useBurnerWallet";
import { readOnlyClient, solscanAccount, solscanTx } from "../../../lib/solana";
import { decodeName, fmtCountdown, fmtTime, readableError } from "../../../lib/format";

function bnNum(v: unknown): number {
  if (v == null) return 0;
  if (typeof (v as { toNumber?: unknown }).toNumber === "function") return (v as { toNumber(): number }).toNumber();
  return Number(v);
}

/**
 * 1v1 Bet party page. Stakes set the odds; winner takes the pot.
 * Part of the pot becomes AMM liquidity others can trade.
 * Resolver (the creator, by default) settles after expiry.
 */
export default function BetPage() {
  const { id } = useParams<{ id: string }>();
  const betId = Number(id);
  const { client, publicKey, status, refresh: refreshWallet } = useBurnerWallet({ storageKey: "partymarkets-burner" });
  const [bet, setBet] = useState<BetVaultAccount | null>(null);
  const [launchedMarketId, setLaunchedMarketId] = useState<number | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [amount, setAmount] = useState(10);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const ro = useMemo(() => readOnlyClient(), []);
  const pda = useMemo(() => {
    try { return ro.betVaultPda(betId); } catch { return null; }
  }, [ro, betId]);

  const load = useCallback(async () => {
    if (!pda) return;
    try {
      const v = await ro.fetchBetVault(pda);
      setBet(v);
      if (!v) setLoadErr(`Bet vault #${betId} not found on devnet (yet — it may still be confirming).`);
      else {
        setLoadErr("");
        if (v.launched) {
          try {
            const m = await ro.fetchMarket(v.market);
            if (m) setLaunchedMarketId(Number(m.marketId));
          } catch { /* market link is a nicety */ }
        }
      }
    } catch (e) { setLoadErr(readableError(e)); }
  }, [pda, ro, betId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) load(); }, 15_000);
    return () => clearInterval(t);
  }, [load]);

  const now = Math.floor(Date.now() / 1000);
  const yesTotal = bet ? bnNum(bet.yesTotal) / 1e6 : 0;
  const noTotal = bet ? bnNum(bet.noTotal) / 1e6 : 0;
  const total = yesTotal + noTotal;
  const minTotal = bet ? bnNum(bet.minTotal) / 1e6 : 0;
  const oddsYes = total > 0 ? Math.round((yesTotal / total) * 100) : 50;
  const commitLeft = bet ? Math.max(bnNum(bet.commitEndTs) - now, 0) : 0;
  const marketLeft = bet ? Math.max(bnNum(bet.marketEndTs) - now, 0) : 0;
  const commitOpen = commitLeft > 0 && !bet?.launched;
  const isResolver = bet && publicKey ? bet.resolver.toBase58() === publicKey.toBase58() : false;
  const canLaunch = !!bet && !bet.launched && commitLeft === 0 && total >= minTotal && minTotal > 0;
  const canResolve = !!bet && bet.launched && marketLeft === 0 && bnNum(bet.winningSide) === 0;
  const settled = bet ? Boolean((bet as unknown as { settled?: boolean }).settled) : false;

  async function act(label: string, fn: () => Promise<string>) {
    if (!client || !pda) return;
    setBusy(label); setErr(""); setMsg("");
    try {
      const sig = await fn();
      setMsg(`${label} confirmed ✓ ${solscanTx(sig)}`);
      await load(); await refreshWallet();
    } catch (e) { setErr(readableError(e)); }
    finally { setBusy(""); }
  }

  if (!pda || Number.isNaN(betId)) return <div className="card">Bad bet id.</div>;

  return (
    <div>
      <p><a href="/">← All parties</a></p>
      {loadErr && <div className="err">{loadErr}</div>}
      {!bet ? (
        <div className="card">Loading bet vault #{betId} from devnet…</div>
      ) : (
        <>
          <h1>{decodeName(bet.name as unknown as number[]) || `Bet #${betId}`}</h1>
          <p>
            <span className="tag">⚔️ 1v1 Bet</span>
            <span className="tag">{bet.launched ? "Launched ✓" : commitOpen ? `${fmtCountdown(commitLeft)} to join` : "Commit window closed"}</span>
            <span className="tag">YES {oddsYes}% · NO {100 - oddsYes}%</span>
            <span className="tag">{bet.commitCount} backers</span>
            <span className="tag">market ends {fmtTime(bnNum(bet.marketEndTs))}</span>
          </p>
          <p className="muted small">
            Bet vault #{betId} · <a href={solscanAccount(pda.toBase58())} target="_blank" rel="noreferrer">view on Solscan (devnet)</a>
            {launchedMarketId !== null && <> · <a href={`/market/${launchedMarketId}`}>trade the market (#{launchedMarketId})</a></>}
          </p>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Pot: {total.toFixed(2)} mUSDC (min {minTotal.toFixed(2)})</h3>
            <p>YES {yesTotal.toFixed(2)} · NO {noTotal.toFixed(2)} — stakes set the odds. Winner takes the pot (minus the part that becomes AMM liquidity for others to trade).</p>
          </div>

          {commitOpen && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Take a side</h3>
              <label>Stake (mUSDC, min 1)</label>
              <input type="number" min={1} max={10000} value={amount} onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))} />
              <div className="row" style={{ marginTop: 12 }}>
                <button className="yes" disabled={!!busy || status !== "ready"} onClick={() => client && act(`Bet ${amount} mUSDC on YES`, () => client.send.betCommit(pda, "yes", amount))}>Bet YES {amount}</button>
                <button className="no" disabled={!!busy || status !== "ready"} onClick={() => client && act(`Bet ${amount} mUSDC on NO`, () => client.send.betCommit(pda, "no", amount))}>Bet NO {amount}</button>
              </div>
            </div>
          )}

          {canLaunch && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Commit window closed — launch the market</h3>
              <p className="muted">Only the creator/resolver launches the bet market.</p>
              <button disabled={!!busy || status !== "ready" || !isResolver} onClick={() => client && act("Launch bet market", async () => (await client.send.launchBetVault(pda)).signature)}>
                🚀 Launch bet market
              </button>
              {!isResolver && <p className="muted small">You are not the resolver for this bet — the creator launches it.</p>}
            </div>
          )}

          {canResolve && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Market ended — resolve it</h3>
              <p className="muted">Only the resolver settles. Post the public source, then pick the winner.</p>
              <div className="row">
                <button className="yes" disabled={!!busy || !isResolver} onClick={() => client && act("Resolve YES", () => client.send.resolveBetVault(pda, "yes"))}>Resolve YES</button>
                <button className="no" disabled={!!busy || !isResolver} onClick={() => client && act("Resolve NO", () => client.send.resolveBetVault(pda, "no"))}>Resolve NO</button>
              </div>
              {!isResolver && <p className="muted small">You are not the resolver for this bet.</p>}
            </div>
          )}

          {bet.launched && bnNum(bet.winningSide) !== 0 && !settled && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Resolved — settle the pot</h3>
              <p className="muted">Winner: {bnNum(bet.winningSide) === 1 ? "YES" : "NO"}. Anyone can settle.</p>
              <button disabled={!!busy || status !== "ready"} onClick={() => client && act("Settle pot", () => client.send.settleBetVault(pda))}>Settle pot</button>
            </div>
          )}

          {settled && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Settled — claim your share</h3>
              <button disabled={!!busy || status !== "ready"} onClick={() => client && act("Claim bet", () => client.send.claimBet(pda))}>Claim my share</button>
            </div>
          )}

          {!bet.launched && commitLeft === 0 && total < minTotal && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Never launched — refund</h3>
              <p className="muted">Too little was committed, so stakes are refundable 1:1.</p>
              <button className="secondary" disabled={!!busy || status !== "ready"} onClick={() => client && act("Refund my bet", () => client.send.refundBet(pda))}>Refund my bet</button>
            </div>
          )}
          {msg && <div className="okbox">{msg}</div>}
          {err && <div className="err">{err}</div>}
          {busy && <p className="muted small">Working… {busy}</p>}
        </>
      )}
    </div>
  );
}
