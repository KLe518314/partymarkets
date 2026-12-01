"use client";
import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useBurnerWallet } from "../lib/useBurnerWallet";
import { parseSentence, type PartyKind } from "../lib/parse";
import { partyName, solscanTx } from "../lib/solana";
import { saveMyParty } from "../lib/registry";
import { readableError } from "../lib/format";

const EXAMPLES = [
  "Will BTC top $200k by Dec 31?",
  "Will SOL pass $300 in 7 days?",
  "Lakers win tonight? 1v1 me — $10",
  "Will it rain in Shanghai tomorrow?",
];

/**
 * One sentence → a party. The Market Agent parses the sentence (rules, with
 * every default labelled); the user confirms the draft; one tap creates the
 * on-chain vault / bet / market with the burner wallet.
 */
export default function CreateParty() {
  const router = useRouter();
  const { client, publicKey, balances, status } = useBurnerWallet({ storageKey: "partymarkets-burner" });
  const [sentence, setSentence] = useState("");
  const [kind, setKind] = useState<PartyKind>("vault");
  const [minTotal, setMinTotal] = useState(50);
  const [commitHours, setCommitHours] = useState(1);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const draft = useMemo(
    () => (sentence.trim() ? parseSentence(sentence, kind) : null),
    [sentence, kind],
  );

  async function create() {
    if (!client || !draft || !publicKey) return;
    if ((balances?.sol ?? 0) < 0.04) {
      setError("You need ~0.04 devnet SOL to create a party (rent + fees). Tap “Get gas” above, or top up at faucet.solana.com — the pm-AMM faucet's SOL reserve is currently dry.");
      return;
    }
    setBusy(true);
    setError("");
    setDone("");
    try {
      const name = partyName(draft.name);
      const commitDurationSecs = Math.max(60, commitHours * 3600);
      if (kind === "vault") {
        if (draft.outcomes.length > 2) {
          const { vaultId, vaultPda, signature } = await client.send.createVaultGroup({
            name, legNames: draft.outcomes, commitDurationSecs, marketDurationSecs: draft.durationSecs, minTotalUsdc: minTotal,
          });
          saveMyParty({ kind: "group", id: vaultId, pda: vaultPda, name, createdAt: Date.now() });
          setDone(`Group vault #${vaultId} created ✓`);
          router.push(`/group/${vaultId}`);
          void signature;
        } else {
          const { vaultId, vaultPda, signature } = await client.send.createVault({
            name, commitDurationSecs, marketDurationSecs: draft.durationSecs, minTotalUsdc: minTotal,
          });
          saveMyParty({ kind: "vault", id: vaultId, pda: vaultPda, name, createdAt: Date.now() });
          setDone(`Vault #${vaultId} created ✓`);
          router.push(`/vault/${vaultId}`);
          void signature;
        }
      } else if (kind === "bet") {
        const { vaultId, betVaultPda, signature } = await client.send.createBetVault({
          name, commitDurationSecs, marketDurationSecs: draft.durationSecs, minTotal,
        });
        saveMyParty({ kind: "bet", id: vaultId, pda: betVaultPda, name, createdAt: Date.now() });
        setDone(`Bet vault #${vaultId} created ✓`);
        router.push(`/bet/${vaultId}`);
        void signature;
      } else {
        const { marketId, marketPda, signature } = await client.send.createMarket({
          name, durationSecs: draft.durationSecs, initialPriceBps: draft.initialPriceBps, depositUsdc: minTotal,
        });
        saveMyParty({ kind: "market", id: marketId, pda: marketPda, name, createdAt: Date.now() });
        setDone(`Market #${marketId} created ✓ — ${solscanTx(signature)}`);
        router.push(`/market/${marketId}`);
      }
    } catch (e) {
      setError(readableError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card">
      <h2 style={{ marginTop: 0 }}>Open a party in one sentence</h2>
      <label htmlFor="sentence">What are you and your friends betting on?</label>
      <textarea
        id="sentence"
        value={sentence}
        onChange={(e) => setSentence(e.target.value)}
        placeholder="Will BTC top $200k by Dec 31?"
      />
      <div className="row" style={{ marginTop: 8 }}>
        {EXAMPLES.map((ex) => (
          <button key={ex} className="ghost" type="button" onClick={() => setSentence(ex)}>{ex}</button>
        ))}
      </div>

      <label>Party type</label>
      <div className="row">
        <button type="button" className={kind === "vault" ? "" : "secondary"} onClick={() => setKind("vault")}>🎉 Crowd Vault — friends fund it together</button>
        <button type="button" className={kind === "bet" ? "" : "secondary"} onClick={() => setKind("bet")}>⚔️ 1v1 Bet — winner takes the pot</button>
        <button type="button" className={kind === "market" ? "" : "secondary"} onClick={() => setKind("market")}>⚡ Instant Market — trade right now</button>
      </div>

      {draft && (
        <div style={{ marginTop: 14 }}>
          <h3>Market Agent read your sentence</h3>
          <p><strong>{draft.question}</strong></p>
          <p className="small">
            <span className="tag">YES / NO</span>
            <span className={draft.parsed.expiry ? "tag ok" : "tag warn"}>{draft.parsed.expiry ? "expiry parsed" : "expiry: 7-day default"}</span>
            <span className={draft.parsed.threshold ? "tag ok" : "tag warn"}>{draft.parsed.threshold ? "threshold parsed" : "no price threshold"}</span>
            <span className="tag">starts at {draft.initialPriceBps / 100}% YES</span>
          </p>
          <p className="muted small">{draft.resolution}</p>
          {draft.warnings.map((w) => <p key={w} className="muted small">⚠️ {w}</p>)}
          {draft.outcomes.length > 2 && (
            <p className="muted small">Multi-outcome detected ({draft.outcomes.join(", ")}) — this opens as a <strong>Group Vault</strong>: friends commit to a leg each, and every leg launches as its own market.</p>
          )}
          <div className="row">
            <div>
              <label>Fund target (mUSDC, min 1 each side)</label>
              <input type="number" min={1} max={10000} value={minTotal} onChange={(e) => setMinTotal(Math.max(1, Number(e.target.value) || 1))} />
            </div>
            {(kind === "vault" || kind === "bet") && (
              <div>
                <label>Friends have this long to join (hours)</label>
                <input type="number" min={1} max={72} value={commitHours} onChange={(e) => setCommitHours(Math.max(1, Number(e.target.value) || 1))} />
              </div>
            )}
          </div>
          <p className="muted small">
            {kind === "vault" && "Crowd Vault: friends commit mUSDC. If the target is met, the market launches and committers become its LPs (they share the creator half of the 2% swap fee). If not, everyone is refunded."}
            {kind === "bet" && "1v1 Bet: stakes set the odds, winner takes the pot. Part of the pot becomes AMM liquidity others can trade. Resolver (you) settles after expiry."}
            {kind === "market" && "Instant Market: seeded with your deposit as liquidity. Anyone can trade YES/NO immediately."}
          </p>
        </div>
      )}

      {error && <div className="err">{error}</div>}
      {done && <div className="okbox">{done}</div>}
      <div style={{ marginTop: 14 }}>
        <button onClick={create} disabled={busy || !draft || status !== "ready"}>
          {busy ? "Creating on devnet…" : "🎲 Create this party"}
        </button>
        {status !== "ready" && <span className="muted small" style={{ marginLeft: 10 }}>Setting up your wallet…</span>}
      </div>
    </div>
  );
}
