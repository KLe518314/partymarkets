"use client";
import { useState } from "react";
import { useBurnerWallet } from "../lib/useBurnerWallet";
import { shortAddr } from "../lib/solana";

/**
 * One-tap wallet for judges and friends: a browser burner wallet, funded
 * with devnet test money. No extension, no devnet switch, no popups.
 * The pm-AMM faucet's SOL reserve is currently dry (solSkipped: "reserve"),
 * so this bar also tries our gas sponsor (/api/fund) when SOL is 0.
 */
export default function BurnerBar() {
  const { publicKey, balances, status, error, refresh, exportKey, reset } = useBurnerWallet({
    storageKey: "partymarkets-burner",
  });
  const [funding, setFunding] = useState(false);
  const [fundMsg, setFundMsg] = useState("");

  async function askSponsor() {
    if (!publicKey) return;
    setFunding(true);
    setFundMsg("");
    try {
      const res = await fetch("/api/fund", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ wallet: publicKey.toBase58() }),
      });
      const body = await res.json();
      setFundMsg(body.sponsored ? `Sponsored ${body.sol} devnet SOL ✓` : (body.reason ?? "Gas sponsor unavailable"));
      await refresh();
    } catch {
      setFundMsg("Gas sponsor unreachable — use faucet.solana.com for devnet SOL.");
    } finally {
      setFunding(false);
    }
  }

  return (
    <div className="card">
      <div className="row" style={{ justifyContent: "space-between" }}>
        <div>
          <strong>Your party wallet</strong>{" "}
          <span className="muted small">
            {status === "ready" ? "ready ✓" : status === "error" ? "needs funds" : "setting up…"}
          </span>
          <div className="muted small">
            {publicKey ? shortAddr(publicKey.toBase58(), 6) : "…"} ·{" "}
            {balances ? `${balances.usdc.toLocaleString()} mUSDC · ${balances.sol.toFixed(3)} SOL` : "…"}
          </div>
          {error && <div className="err" style={{ marginTop: 8 }}>{error}</div>}
          {fundMsg && <div className="small" style={{ marginTop: 8 }}>{fundMsg}</div>}
        </div>
        <div className="row" style={{ flex: "0 0 auto" }}>
          {balances && balances.sol < 0.01 && (
            <button className="secondary" onClick={askSponsor} disabled={funding}>
              {funding ? "Asking…" : "Get gas (0.05 SOL)"}
            </button>
          )}
          <button className="ghost" onClick={() => { navigator.clipboard?.writeText(exportKey() ?? ""); setFundMsg("Wallet key copied — import it in Phantom to keep this wallet."); }}>Copy key</button>
          <button className="ghost" onClick={() => { reset(); setFundMsg("New wallet created."); }}>New wallet</button>
          <button className="ghost" onClick={() => refresh()}>Refresh</button>
        </div>
      </div>
      <p className="muted small" style={{ margin: "10px 0 0" }}>
        Devnet burner wallet, stored only in this browser. Play money — never send real funds to it.
      </p>
    </div>
  );
}
