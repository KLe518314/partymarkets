/**
 * PartyMarkets Market Agent — sentence → market draft.
 *
 * Deterministic, no fake AI: every field is either parsed from the sentence
 * or marked as a default. An optional LLM polish step lives in
 * /api/parse and only rewrites wording — it never invents an expiry,
 * a threshold or a resolution source. If the LLM is not configured, the
 * rule parser below is the whole agent, and the UI says so.
 */

export type PartyKind = "vault" | "bet" | "market";

export interface MarketDraft {
  kind: PartyKind;
  /** On-chain market/vault name (1..64 bytes, enforced again at submit). */
  name: string;
  /** Human-readable question shown in the UI (may be longer than `name`). */
  question: string;
  outcomes: string[]; // ["YES","NO"] or 2..8 leg names for a group
  durationSecs: number;
  commitDurationSecs: number;
  minTotalUsdc: number;
  initialPriceBps: number;
  resolution: string;
  /** What the parser actually found vs. defaulted — shown in the UI. */
  parsed: { expiry: boolean; threshold: boolean; mode: boolean; odds: boolean };
  warnings: string[];
}

const DAY = 86_400;

function truncateBytes(s: string, maxBytes = 64): string {
  const enc = new TextEncoder();
  let out = "";
  for (const ch of s) {
    if (enc.encode(out + ch).length > maxBytes) break;
    out += ch;
  }
  return out || "PartyMarkets party";
}

function parseExpiryDays(text: string, now = new Date()): { days: number; found: boolean } {
  const t = text.toLowerCase();
  // English: in N days / by Dec 31 / tonight / tomorrow / this weekend / end of year
  const inDays = t.match(/in\s+(\d+)\s*days?/);
  if (inDays) return { days: Math.max(1, Math.min(90, Number(inDays[1]))), found: true };
  const inHours = t.match(/in\s+(\d+)\s*hours?/);
  if (inHours) return { days: Math.max(1, Math.ceil(Number(inHours[1]) / 24)), found: true };
  if (/\btonight\b/.test(t)) return { days: 1, found: true };
  if (/\btomorrow\b/.test(t)) return { days: 1, found: true };
  if (/this weekend/.test(t)) return { days: 3, found: true };
  if (/end of (the )?year|by (dec|december) 31/.test(t)) {
    const dec31 = new Date(now.getFullYear(), 11, 31);
    const days = Math.max(1, Math.ceil((dec31.getTime() - now.getTime()) / 86_400_000));
    return { days, found: true };
  }
  const byMonth = t.match(/by\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+(\d{1,2})/);
  if (byMonth) {
    const months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
    const target = new Date(now.getFullYear(), months.indexOf(byMonth[1].slice(0, 3)), Number(byMonth[2]));
    if (target.getTime() < now.getTime()) target.setFullYear(target.getFullYear() + 1);
    return { days: Math.max(1, Math.ceil((target.getTime() - now.getTime()) / 86_400_000)), found: true };
  }
  // Chinese: 今晚 / 明天 / 本周末 / 年底 / N天后 / 12月31日前
  if (/今晚/.test(text)) return { days: 1, found: true };
  if (/明天/.test(text)) return { days: 1, found: true };
  if (/本周末/.test(text)) return { days: 3, found: true };
  if (/年底/.test(text)) {
    const dec31 = new Date(now.getFullYear(), 11, 31);
    return { days: Math.max(1, Math.ceil((dec31.getTime() - now.getTime()) / 86_400_000)), found: true };
  }
  const cnDays = text.match(/(\d+)\s*天后/);
  if (cnDays) return { days: Math.max(1, Math.min(90, Number(cnDays[1]))), found: true };
  const cnDate = text.match(/(\d{1,2})月(\d{1,2})[日号]/);
  if (cnDate) {
    const target = new Date(now.getFullYear(), Number(cnDate[1]) - 1, Number(cnDate[2]));
    if (target.getTime() < now.getTime()) target.setFullYear(target.getFullYear() + 1);
    return { days: Math.max(1, Math.ceil((target.getTime() - now.getTime()) / 86_400_000)), found: true };
  }
  return { days: 7, found: false };
}

function parseThreshold(text: string): { threshold: string | null; asset: string | null } {
  const m = text.match(/(BTC|Bitcoin|比特币|SOL|Solana|ETH|Ethereum|以太坊|DOGE|狗狗币)\b[^$¥\d]{0,12}(\$|¥)?\s*([\d,]+(?:\.\d+)?)\s*(k|K|万)?/i);
  if (m) {
    const asset = m[1].toUpperCase().includes("比特") ? "BTC" : m[1].toUpperCase().includes("SOL") ? "SOL" : m[1].toUpperCase();
    let num = Number(m[3].replace(/,/g, ""));
    if (m[4] && /k/i.test(m[4])) num *= 1_000;
    if (m[4] === "万") num *= 10_000;
    return { threshold: `${asset} ${num.toLocaleString()}`, asset };
  }
  const plain = text.match(/\$\s*([\d,]+(?:\.\d+)?)\s*(k|K)?/);
  if (plain) {
    let num = Number(plain[1].replace(/,/g, ""));
    if (plain[2]) num *= 1_000;
    return { threshold: `$${num.toLocaleString()}`, asset: null };
  }
  return { threshold: null, asset: null };
}

function detectKind(text: string, explicit?: PartyKind): { kind: PartyKind; found: boolean } {
  if (explicit) return { kind: explicit, found: true };
  const t = text.toLowerCase();
  if (/(1v1|1 v 1|单挑|对赌|challenge me|bet me|敢不敢)/.test(t) || /单挑|对赌/.test(text))
    return { kind: "bet", found: true };
  if (/(instant|now|right now|马上开|直接开)/.test(t)) return { kind: "market", found: true };
  return { kind: "vault", found: false }; // default: the PartyMarkets wedge is the crowd vault
}

function detectOdds(text: string): { bps: number; found: boolean } {
  const m = text.match(/(\d{1,2})\s*%/);
  if (m) {
    const p = Math.max(1, Math.min(99, Number(m[1])));
    return { bps: p * 100, found: true };
  }
  return { bps: 5000, found: false };
}

/** "Who wins: A, B, C?" / "谁赢：A、B、C？" → multi-outcome legs (2..8). */
function detectLegs(text: string): string[] | null {
  const m = text.match(/[:：]\s*([^?？\n]+)$/);
  if (!m) return null;
  const parts = m[1].split(/[,，、\/]/).map((s) => s.trim()).filter(Boolean);
  if (parts.length >= 2 && parts.length <= 8 && parts.every((p) => p.length <= 32)) return parts;
  return null;
}

export function parseSentence(input: string, explicitKind?: PartyKind, now = new Date()): MarketDraft {
  const text = input.trim();
  const warnings: string[] = [];
  if (!text) {
    return {
      kind: "vault", name: "PartyMarkets party", question: "",
      outcomes: ["YES", "NO"], durationSecs: 7 * DAY, commitDurationSecs: 3600,
      minTotalUsdc: 50, initialPriceBps: 5000,
      resolution: "Creator resolves after expiry with a public source link.",
      parsed: { expiry: false, threshold: false, mode: false, odds: false },
      warnings: ["Type a sentence first — e.g. “Will BTC top $200k by Dec 31?”"],
    };
  }
  const { kind, found: modeFound } = detectKind(text, explicitKind);
  const expiry = parseExpiryDays(text, now);
  const { threshold } = parseThreshold(text);
  const odds = detectOdds(text);
  const legs = kind === "vault" ? detectLegs(text) : null;
  if (!expiry.found) warnings.push("No expiry found — defaulted to 7 days. Add “by Dec 31” / “今晚” to set it.");
  if (kind === "vault" && !modeFound) warnings.push("Mode defaulted to Crowd Vault (friends fund it together). Pick 1v1 Bet for a head-to-head.");
  const question = text.replace(/\s+/g, " ").slice(0, 200);
  const name = truncateBytes(question.replace(/[?？]$/, ""));
  const expiryLabel = expiry.found ? `by the parsed expiry (${expiry.days} day${expiry.days > 1 ? "s" : ""})` : "within 7 days";
  const resolution = threshold
    ? `Resolves YES if ${threshold} is reached ${expiryLabel}, judged on the public price (CoinGecko) at expiry. Creator resolves after expiry and posts the source link; on-chain resolution is final.`
    : `Resolves YES if “${question}” happens ${expiryLabel}, judged on a public source the creator links at resolution. Creator resolves after expiry; on-chain resolution is final.`;
  return {
    kind,
    name,
    question,
    outcomes: legs ?? ["YES", "NO"],
    durationSecs: Math.max(300, expiry.days * DAY),
    commitDurationSecs: 3600,
    minTotalUsdc: kind === "bet" ? 10 : 50,
    initialPriceBps: odds.bps,
    resolution,
    parsed: { expiry: expiry.found, threshold: !!threshold, mode: modeFound, odds: odds.found },
    warnings,
  };
}

/** Share text for a party — plain, no hype, no yield promises. */
export function shareText(draft: MarketDraft, url: string): string {
  return `🎲 ${draft.question}\nJoin the party — fund it together, trade YES/NO on Solana devnet (play money, $0 real value).\n${url}`;
}
