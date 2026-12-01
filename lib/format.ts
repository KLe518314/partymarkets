/** Decode an on-chain pm-AMM name (number[] bytes) to text. */
export function decodeName(name: number[] | Uint8Array | undefined): string {
  if (!name) return "";
  try {
    return Buffer.from(name).toString("utf8").replace(/\0/g, "").trim();
  } catch {
    return "";
  }
}

export function fmtUsdc(raw6dp: number | null | undefined): string {
  if (raw6dp == null || Number.isNaN(raw6dp)) return "—";
  return (raw6dp / 1_000_000).toLocaleString("en-US", { maximumFractionDigits: 2 });
}

export function fmtPct(price01: number): string {
  return `${(price01 * 100).toFixed(1)}%`;
}

export function fmtCountdown(secondsLeft: number): string {
  if (secondsLeft <= 0) return "expired";
  const d = Math.floor(secondsLeft / 86_400);
  const h = Math.floor((secondsLeft % 86_400) / 3600);
  const m = Math.floor((secondsLeft % 3600) / 60);
  if (d > 0) return `${d}d ${h}h left`;
  if (h > 0) return `${h}h ${m}m left`;
  return `${m}m left`;
}

export function fmtTime(tsSecs: number): string {
  return new Date(tsSecs * 1000).toLocaleString("en-US", {
    month: "short", day: "numeric", hour: "2-digit", minute: "2-digit",
  });
}

/** Map a raw SDK/Anchor error to one readable line for the UI. */
export function readableError(e: unknown): string {
  const msg = e instanceof Error ? e.message : String(e);
  if (/SlippageExceeded|6007/.test(msg)) return "Price moved — slippage too high. Try a smaller amount.";
  if (/AccountNotInitialized|3012/.test(msg)) return "Token account missing — try the trade again (the app creates it).";
  if (/429|rate limit/i.test(msg)) return "Devnet RPC is rate-limited right now. Wait 15 seconds and retry.";
  if (/TransactionExpiredTimeout|not confirmed in/.test(msg)) return "Devnet is slow — the transaction may still have landed. Check Solscan before retrying.";
  if (/faucet|429/.test(msg)) return msg.slice(0, 200);
  return msg.slice(0, 300);
}
