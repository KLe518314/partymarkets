"use client";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { PublicKey } from "@solana/web3.js";
import type { CommitmentVaultGroupAccount } from "@pm-amm/sdk";
import { useBurnerWallet } from "../../../lib/useBurnerWallet";
import { readOnlyClient, solscanAccount, solscanTx } from "../../../lib/solana";
import { decodeName, fmtCountdown, fmtTime, readableError } from "../../../lib/format";

function bnNum(v: unknown): number {
  if (v == null) return 0;
  if (typeof (v as { toNumber?: unknown }).toNumber === "function") return (v as { toNumber(): number }).toNumber();
  return Number(v);
}

/**
 * Multi-outcome Group Vault party page ("Who wins: A, B, C?").
 * Friends commit mUSDC to a leg each. When the target is met, the group
 * launches and every leg becomes its own pm-AMM market. If the target is
 * missed, everyone is refunded.
 */
export default function GroupPage() {
  const { id } = useParams<{ id: string }>();
  const vaultId = Number(id);
  const { client, status, refresh: refreshWallet } = useBurnerWallet({ storageKey: "partymarkets-burner" });
  const [vault, setVault] = useState<CommitmentVaultGroupAccount | null>(null);
  const [legMarketIds, setLegMarketIds] = useState<(number | null)[]>([]);
  const [loadErr, setLoadErr] = useState("");
  const [amount, setAmount] = useState(10);
  const [busy, setBusy] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const ro = useMemo(() => readOnlyClient(), []);
  const pda = useMemo(() => {
    try { return ro.vaultGroupPda(vaultId); } catch { return null; }
  }, [ro, vaultId]);

  const load = useCallback(async () => {
    if (!pda) return;
    try {
      const v = await ro.fetchVaultGroup(pda);
      setVault(v);
      if (!v) {
        setLoadErr(`Group vault #${vaultId} not found on devnet (yet — it may still be confirming).`);
        return;
      }
      setLoadErr("");
      if (v.groupMarketInitialized) {
        try {
          const g = await ro.fetchGroup(v.groupMarket);
          const ids: (number | null)[] = [];
          for (const legPda of g?.legs ?? []) {
            try {
              const m = await ro.fetchMarket(legPda);
              ids.push(m ? Number(m.marketId) : null);
            } catch { ids.push(null); }
          }
          setLegMarketIds(ids);
        } catch { /* leg links are a nicety */ }
      }
    } catch (e) { setLoadErr(readableError(e)); }
  }, [pda, ro, vaultId]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) load(); }, 15_000);
    return () => clearInterval(t);
  }, [load]);

  const now = Math.floor(Date.now() / 1000);
  const legNames: string[] = vault ? (vault.legNames as unknown as number[][]).map((n) => decodeName(n)) : [];
  const legTotals: number[] = vault ? (vault.legTotals as unknown as unknown[]).map((b) => bnNum(b) / 1e6) : [];
  const total = legTotals.reduce((a, b) => a + b, 0);
  const minTotal = vault ? bnNum(vault.minTotal) / 1e6 : 0;
  const commitLeft = vault ? Math.max(bnNum(vault.commitEndTs) - now, 0) : 0;
  const commitOpen = commitLeft > 0 && !vault?.groupMarketInitialized;
  const canLaunch = !!vault && !vault.groupMarketInitialized && commitLeft === 0 && total >= minTotal && minTotal > 0;
  const canRefund = !!vault && !vault.groupMarketInitialized && commitLeft === 0 && total < minTotal;
  const legsLaunched = vault ? Number(vault.legsLaunched) : 0;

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

  async function launchAll() {
    if (!client || !pda || !vault) return;
    setBusy("Launching group…"); setErr(""); setMsg("");
    try {
      const launched = await client.send.launchVaultGroupMarket(pda);
      const groupPda = new PublicKey(launched.groupPda);
      setMsg(`Group #${launched.groupId} launched ✓ — now launching legs…`);
      for (let i = 0; i < legNames.length; i++) {
        const { marketId } = await client.send.launchVaultGroupLeg(pda, groupPda, i);
        setMsg(`Leg ${i + 1}/${legNames.length} launched (Market #${marketId}) ✓`);
      }
      setMsg(`All ${legNames.length} legs launched ✓ — trade them from the links below.`);
      await load(); await refreshWallet();
    } catch (e) { setErr(readableError(e)); }
    finally { setBusy(""); }
  }

  if (!pda || Number.isNaN(vaultId)) return <div className="card">Bad group id.</div>;

  return (
    <div>
      <p><a href="/">← All parties</a></p>
      {loadErr && <div className="err">{loadErr}</div>}
      {!vault ? (
        <div className="card">Loading group vault #{vaultId} from devnet…</div>
      ) : (
        <>
          <h1>{decodeName(vault.name as unknown as number[]) || `Group #${vaultId}`}</h1>
          <p>
            <span className="tag">🏆 Group Vault</span>
            <span className="tag">{vault.groupMarketInitialized ? `Launched ✓ (${legsLaunched}/${legNames.length} legs)` : commitOpen ? `${fmtCountdown(commitLeft)} to join` : "Commit window closed"}</span>
            <span className="tag">{vault.commitCount} backers</span>
            <span className="tag">market ends {fmtTime(bnNum(vault.marketEndTs))}</span>
          </p>
          <p className="muted small">
            Group vault #{vaultId} · <a href={solscanAccount(pda.toBase58())} target="_blank" rel="noreferrer">view on Solscan (devnet)</a>
          </p>

          <div className="card">
            <h3 style={{ marginTop: 0 }}>{total.toFixed(2)} / {minTotal.toFixed(2)} mUSDC committed</h3>
            <div className="bar"><div style={{ width: `${minTotal > 0 ? Math.min(100, (total / minTotal) * 100) : 0}%` }} /></div>
            {legNames.map((name, i) => (
              <p key={i}>
                <strong>{name}</strong> — {(legTotals[i] ?? 0).toFixed(2)} mUSDC
                {legMarketIds[i] !== null && legMarketIds[i] !== undefined && (
                  <> · <a href={`/market/${legMarketIds[i]}`}>trade (Market #{legMarketIds[i]})</a></>
                )}
              </p>
            ))}
          </div>

          {commitOpen && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Back a leg</h3>
              <label>Amount (mUSDC, min 1)</label>
              <input type="number" min={1} max={10000} value={amount} onChange={(e) => setAmount(Math.max(1, Number(e.target.value) || 1))} />
              <div className="row" style={{ marginTop: 12 }}>
                {legNames.map((name, i) => (
                  <button key={i} disabled={!!busy || status !== "ready"} onClick={() => client && act(`Commit ${amount} mUSDC to ${name}`, () => client.send.vaultCommitGroup(pda, i, amount))}>
                    {name} +{amount}
                  </button>
                ))}
              </div>
              <p className="muted small">Your commit is your liquidity on that leg. If the target is met you become an LP; if it is missed, refund it below after the window closes.</p>
            </div>
          )}

          {canLaunch && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Target met — launch the group</h3>
              <p className="muted">Anyone can launch it (permissionless): first the group, then one market per leg.</p>
              <button disabled={!!busy || status !== "ready"} onClick={launchAll}>🚀 Launch group + all legs</button>
            </div>
          )}
          {canRefund && (
            <div className="card">
              <h3 style={{ marginTop: 0 }}>Target missed — refund</h3>
              <p className="muted">The group never launched, so every commit is refundable 1:1.</p>
              <button className="secondary" disabled={!!busy || status !== "ready"} onClick={() => client && act("Refund my commits", () => client.send.refundCommitGroup(pda))}>Refund my commits</button>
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
