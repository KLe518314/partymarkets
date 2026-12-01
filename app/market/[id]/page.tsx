"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import type { MarketAccount, SwapDirection } from "@pm-amm/sdk";
import { useBurnerWallet } from "../../../lib/useBurnerWallet";
import { readOnlyClient, solscanAccount, solscanTx } from "../../../lib/solana";
import { marketState, minOutput, quoteSwap } from "../../../lib/pm-amm-helpers";
import { decodeName, fmtCountdown, fmtPct, fmtTime, readableError } from "../../../lib/format";

function bnNum(v: unknown): number {
  if (v == null) return 0;
  if (typeof (v as { toNumber?: unknown }).toNumber === "function") return (v as { toNumber(): number }).toNumber();
  return Number(v);
}

export default function MarketPage() {
  const { id } = useParams<{ id: string }>();
  const marketId = Number(id);
  const { client, publicKey, status, refresh: refreshWallet } = useBurnerWallet({ storageKey: "partymarkets-burner" });
  const [market, setMarket] = useState<MarketAccount | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [yesBal, setYesBal] = useState(0);
  const [noBal, setNoBal] = useState(0);
  const [amount, setAmount] = useState(5);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [source, setSource] = useState("");
  const [resolution, setResolution] = useState<{ side: string; source: string; at: number } | null>(null);

  const resolutionKey = `partymarkets-resolution-${marketId}`;
  useEffect(() => {
    try {
      const saved = localStorage.getItem(resolutionKey);
      if (saved) setResolution(JSON.parse(saved));
    } catch { /* no record yet */ }
  }, [resolutionKey]);

  const sourceOk = /^https?:\/\/.+\..+/.test(source.trim());

  async function resolve(side: "yes" | "no") {
    if (!client || !pda || !sourceOk) return;
    setBusy("Resolving…"); setErr(""); setMsg("");
    try {
      const sig = await client.send.resolveMarket(pda, side);
      const record = { side: side.toUpperCase(), source: source.trim(), at: Date.now() };
      try { localStorage.setItem(resolutionKey, JSON.stringify(record)); } catch { /* record is a nicety */ }
      setResolution(record);
      setMsg(`Resolved ${record.side} ✓ — source recorded below. ${solscanTx(sig)}`);
      await load(); await loadBalances(); await refreshWallet();
    } catch (e) { setErr(readableError(e)); }
    finally { setBusy(""); }
  }

  const ro = useMemo(() => readOnlyClient(), []);
  const pda = useMemo(() => {
    try { return ro.marketPda(marketId); } catch { return null; }
  }, [ro, marketId]);

  const load = useCallback(async () => {
    if (!pda) return;
    try {
      const m = await ro.fetchMarket(pda);
      setMarket(m);
      if (!m) setLoadErr(`Market #${marketId} not found on devnet (yet — it may still be confirming).`);
      else setLoadErr("");
    } catch (e) {
      setLoadErr(readableError(e));
    }
  }, [pda, ro, marketId]);

  const loadBalances = useCallback(async () => {
    if (!pda || !publicKey) return;
    try {
      const conn = ro.connection;
      const ata = (mint: PublicKey) => getAssociatedTokenAddressSync(mint, publicKey);
      const bal = async (mint: PublicKey) => {
        try { return Number((await conn.getTokenAccountBalance(ata(mint))).value.amount); } catch { return 0; }
      };
      setYesBal(await bal(ro.yesMint(pda)));
      setNoBal(await bal(ro.noMint(pda)));
    } catch { /* balances are a nicety */ }
  }, [pda, publicKey, ro]);

  useEffect(() => { load(); loadBalances(); }, [load, loadBalances]);
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) { load(); loadBalances(); } }, 15_000);
    return () => clearInterval(t);
  }, [load, loadBalances]);

  const state = market ? marketState(market) : null;
  const isAuthority = market && publicKey ? market.authority.toBase58() === publicKey.toBase58() : false;

  async function trade(direction: SwapDirection) {
    if (!client || !pda || !market) return;
    setBusy(direction); setErr(""); setMsg("");
    try {
      const amountRaw = Math.round(amount * 1_000_000);
      const q = quoteSwap(market, direction, amountRaw);
      const sig = await client.send.swap(pda, direction, amountRaw, minOutput(q));
      setMsg(`Trade confirmed ✓ — got ~${(q.out / 1_000_000).toFixed(2)} (fee ${(q.fee / 1_000_000).toFixed(2)} mUSDC). ${solscanTx(sig)}`);
      await load(); await loadBalances(); await refreshWallet();
    } catch (e) { setErr(readableError(e)); }
    finally { setBusy(""); }
  }

  async function act(label: string, fn: () => Promise<string>) {
    setBusy(label); setErr(""); setMsg("");
    try {
      const sig = await fn();
      setMsg(`${label} confirmed ✓ ${solscanTx(sig)}`);
      await load(); await loadBalances(); await refreshWallet();
    } catch (e) { setErr(readableError(e)); }
    finally { setBusy(""); }
  }

  if (!pda || Number.isNaN(marketId)) return <div className="card">Bad market id.</div>;

  return (
    <div>
      <p><a href="/">← All parties</a></p>
      {loadErr && <div className="err">{loadErr}</div>}
      {!market ? (
        <div className="card">Loading market #{marketId} from devnet…</div>
      ) : (
        <>
          <h1>{decodeName(market.name as unknown as number[]) || `Market #${marketId}`}</h1>
          <p>
            <span className="tag">{market.resolved ? `Resolved: ${market.winningSide === 1 ? "YES won" : market.winningSide === 2 ? "NO won" : "—"}` : "Live"}</span>
            <span className="tag">YES {state ? fmtPct(state.price) : "—"}</span>
            <span className="tag">{fmtCountdown(state?.secondsLeft ?? 0)}</span>
            <span className="tag">ends {fmtTime(bnNum(market.endTs))}</span>
          </p>
          <p className="muted small">
            Market #{marketId} · <a href={solscanAccount(pda.toBase58())} target="_blank" rel="noreferrer">view on Solscan (devnet)</a> ·
            creator {market.authority.toBase58().slice(0, 6)}… · your YES {(yesBal / 1e6).toFixed(2)} · your NO {(noBal / 1e6).toFixed(2)}
          </p>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>Trade YES / NO</h3>
            <label>Amount (mUSDC)</label>
            <input type="number" min={1} max={1000} value={amount} onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))} />
            <div className="row" style={{ marginTop: 12 }}>
              <button className="yes" disabled={!!busy || status !== "ready" || market.resolved} onClick={() => trade("usdcToYes")}>Buy YES</button>
              <button className="no" disabled={!!busy || status !== "ready" || market.resolved} onClick={() => trade("usdcToNo")}>Buy NO</button>
              <button className="secondary" disabled={!!busy || status !== "ready" || market.resolved || yesBal <= 0} onClick={() => trade("yesToUsdc")}>Sell YES ({(yesBal / 1e6).toFixed(1)})</button>
              <button className="secondary" disabled={!!busy || status !== "ready" || market.resolved || noBal <= 0} onClick={() => trade("noToUsdc")}>Sell NO ({(noBal / 1e6).toFixed(1)})</button>
            </div>
            <p className="muted small">2% fee on the USDC leg (half to the protocol DAO, half to the market creator). YES↔NO swaps are free. Quotes use the pm-AMM helpers, fee included, 1% slippage.</p>
            <div className="row">
              <button className="secondary" disabled={!!busy || status !== "ready"} onClick={() => client && act("Deposit liquidity", () => client.send.depositLiquidity(pda, amount))}>+ Add {amount} mUSDC liquidity</button>
              <button className="secondary" disabled={!!busy || status !== "ready" || (yesBal <= 0 && noBal <= 0)} onClick={() => client && act("Redeem pair", () => client.send.redeemPair(pda, Math.min(yesBal, noBal)))}>Redeem YES+NO pair → USDC</button>
            </div>
          </div>

          {market.resolved ? (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Resolved — claim your winnings</h3>
              <p className="muted">1 winning token = 1 mUSDC. Losing tokens are worth $0.</p>
              {resolution ? (
                <p className="small">Resolved {resolution.side} by the creator on {new Date(resolution.at).toLocaleString()} — source: <a href={resolution.source} target="_blank" rel="noreferrer">{resolution.source}</a></p>
              ) : (
                <p className="muted small">No source was recorded for this resolution (the program stores no source field — it lives in the creator&apos;s browser record). Check the creator&apos;s own post if you need the evidence.</p>
              )}
              <button disabled={!!busy || status !== "ready"} onClick={() => client && act("Claim winnings", () => client.send.claimWinnings(pda))}>Claim winnings</button>
            </div>
          ) : isAuthority && state?.expired ? (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>You created this market — resolve it</h3>
              <p className="muted">Resolution is final on-chain and there is no undo — winners claim straight from the program. Paste the public source that decides it, so everyone can check your call, then pick the winner. Resolve once, honestly.</p>
              <label>Public source (required — a news page, score page, official announcement)</label>
              <input type="url" placeholder="https://…" value={source} onChange={(e) => setSource(e.target.value)} />
              <div className="row" style={{ marginTop: 12 }}>
                <button className="yes" disabled={!!busy || !sourceOk} onClick={() => resolve("yes")}>Resolve YES</button>
                <button className="no" disabled={!!busy || !sourceOk} onClick={() => resolve("no")}>Resolve NO</button>
              </div>
              {!sourceOk && <p className="muted small">Paste a full https:// link first — a resolution with no checkable source is not a real settlement.</p>}
            </div>
          ) : (
            <p className="muted small">Only the creator can resolve, after expiry. If you opened this from a shared link, trade — the creator settles it.</p>
          )}
          {msg && <div className="okbox">{msg}</div>}
          {err && <div className="err">{err}</div>}
          {busy && <p className="muted small">Working… {busy}</p>}
        </>
      )}
    </div>
  );
}
