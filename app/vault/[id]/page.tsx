"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import type { CommitmentVaultAccount } from "@pm-amm/sdk";
import { useBurnerWallet } from "../../../lib/useBurnerWallet";
import { readOnlyClient, solscanAccount, solscanTx } from "../../../lib/solana";
import { decodeName, fmtCountdown, fmtTime, readableError } from "../../../lib/format";

function bnNum(v: unknown): number {
  if (v == null) return 0;
  if (typeof (v as { toNumber?: unknown }).toNumber === "function") return (v as { toNumber(): number }).toNumber();
  return Number(v);
}

/**
 * Crowd Vault party page. Friends commit mUSDC; when the target is met the
 * market launches (anyone can launch it) and committers become its LPs.
 * If the target is missed, everyone is refunded.
 */
export default function VaultPage() {
  const { id } = useParams<{ id: string }>();
  const vaultId = Number(id);
  const { client, publicKey, status, refresh: refreshWallet } = useBurnerWallet({ storageKey: "partymarkets-burner" });
  const [vault, setVault] = useState<CommitmentVaultAccount | null>(null);
  const [launchedMarketId, setLaunchedMarketId] = useState<number | null>(null);
  const [loadErr, setLoadErr] = useState("");
  const [amount, setAmount] = useState(10);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const ro = useMemo(() => readOnlyClient(), []);
  const pda = useMemo(() => {
    try { return ro.vaultPda(vaultId); } catch { return null; }
  }, [ro, vaultId]);

  const load = useCallback(async () => {
    if (!pda) return;
    try {
      const v = await ro.fetchVault(pda);
      setVault(v);
      if (!v) setLoadErr(`Vault #${vaultId} not found on devnet (yet — it may still be confirming).`);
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
  }, [pda, ro, vaultId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) load(); }, 15_000);
    return () => clearInterval(t);
  }, [load]);

  const now = Math.floor(Date.now() / 1000);
  const yesTotal = vault ? bnNum(vault.yesTotal) / 1e6 : 0;
  const noTotal = vault ? bnNum(vault.noTotal) / 1e6 : 0;
  const total = yesTotal + noTotal;
  const minTotal = vault ? bnNum(vault.minTotal) / 1e6 : 0;
  const commitLeft = vault ? Math.max(bnNum(vault.commitEndTs) - now, 0) : 0;
  const commitOpen = commitLeft > 0 && !vault?.launched;
  const canLaunch = !!vault && !vault.launched && commitLeft === 0 && total >= minTotal && minTotal > 0;
  const canRefund = !!vault && !vault.launched && commitLeft === 0 && total < minTotal;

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

  if (!pda || Number.isNaN(vaultId)) return <div className="card">Bad vault id.</div>;

  return (
    <div>
      <p><a href="/">← All parties</a></p>
      {loadErr && <div className="err">{loadErr}</div>}
      {!vault ? (
        <div className="card">Loading vault #{vaultId} from devnet…</div>
      ) : (
        <>
          <h1>{decodeName(vault.name as unknown as number[]) || `Vault #${vaultId}`}</h1>
          <p>
            <span className="tag">🎉 Crowd Vault</span>
            <span className="tag">{vault.launched ? "Launched ✓" : commitOpen ? `${fmtCountdown(commitLeft)} to join` : "Commit window closed"}</span>
            <span className="tag">{vault.commitCount} backers</span>
            <span className="tag">market ends {fmtTime(bnNum(vault.marketEndTs))}</span>
          </p>
          <p className="muted small">
            Vault #{vaultId} · <a href={solscanAccount(pda.toBase58())} target="_blank" rel="noreferrer">view on Solscan (devnet)</a>
          </p>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>{total.toFixed(2)} / {minTotal.toFixed(2)} mUSDC committed</h3>
            <div className="bar"><div style={{ width: `${minTotal > 0 ? Math.min(100, (total / minTotal) * 100) : 0}%` }} /></div>
            <p>YES {yesTotal.toFixed(2)} · NO {noTotal.toFixed(2)} — your side becomes your LP position when the market launches.</p>
            {vault.launched && (
              <p>
                Market launched ✓ —{" "}
                {launchedMarketId !== null ? (
                  <a href={`/market/${launchedMarketId}`}>trade it here (Market #{launchedMarketId})</a>
                ) : (
                  "find it in “Live on devnet” on the home page."
                )}
              </p>
            )}
          </div>

          {commitOpen && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Join the party</h3>
              <label>Amount (mUSDC, min 1)</label>
              <input type="number" min={1} max={10000} value={amount} onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))} />
              <div className="row" style={{ marginTop: 12 }}>
                <button className="yes" disabled={!!busy || status !== "ready"} onClick={() => client && act(`Commit ${amount} mUSDC to YES`, () => client.send.vaultCommit(pda, "yes", amount))}>Commit YES {amount}</button>
                <button className="no" disabled={!!busy || status !== "ready"} onClick={() => client && act(`Commit ${amount} mUSDC to NO`, () => client.send.vaultCommit(pda, "no", amount))}>Commit NO {amount}</button>
              </div>
              <p className="muted small">Your commit is your liquidity: if the target is met you become an LP and share the creator half of the 2% swap fee. If the target is missed, refund it below after the window closes.</p>
            </div>
          )}

          {canLaunch && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Target met — launch the market</h3>
              <p className="muted">Anyone can launch it (permissionless). Launching creates the pm-AMM market with the committed funds as liquidity.</p>
              <button disabled={!!busy || status !== "ready"} onClick={() => client && act("Launch market", async () => (await client.send.launchVaultMarket(pda)).signature)}>🚀 Launch market</button>
            </div>
          )}
          {canRefund && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Target missed — refund</h3>
              <p className="muted">The vault never launched, so every commit is refundable 1:1.</p>
              <button className="secondary" disabled={!!busy || status !== "ready"} onClick={() => client && act("Refund my commit", () => client.send.refundCommit(pda))}>Refund my commit</button>
            </div>
          )}
          {vault.launched && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>After the market resolves</h3>
              <p className="muted">Committers claim their LP share here once the launched market is resolved.</p>
              <button className="secondary" disabled={!!busy || status !== "ready"} onClick={() => client && act("Claim committer share", () => client.send.claimCommitter(pda, vault.market))}>Claim committer share</button>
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
