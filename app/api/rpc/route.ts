import { NextResponse } from "next/server";

/**
 * Same-origin Solana RPC proxy (devnet only).
 *
 * The browser's @solana/web3.js Connection points at /api/rpc, so the
 * Helius API key never leaves the server. Upstream is the Helius devnet
 * endpoint when HELIUS_API_KEY is set (server env only, never NEXT_PUBLIC_,
 * never committed); otherwise it falls back to the public devnet endpoint,
 * exactly as the app behaved before.
 *
 * The request JSON body is forwarded as-is and the upstream JSON is
 * returned as-is, preserving its status code.
 */
const PUBLIC_DEVNET = "https://api.devnet.solana.com";
const HELIUS_DEVNET = "https://devnet.helius-rpc.com";

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const key = process.env.HELIUS_API_KEY?.trim();
  const upstream = key
    ? `${HELIUS_DEVNET}/?api-key=${encodeURIComponent(key)}`
    : PUBLIC_DEVNET;
  try {
    const res = await fetch(upstream, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30_000),
    });
    const text = await res.text();
    return new NextResponse(text, {
      status: res.status,
      headers: { "Content-Type": "application/json" },
    });
  } catch (e) {
    return NextResponse.json(
      { error: `Upstream RPC unreachable: ${(e as Error).message}` },
      { status: 502 },
    );
  }
}
