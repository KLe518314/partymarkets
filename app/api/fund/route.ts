import { NextResponse } from "next/server";
import { Connection, Keypair, LAMPORTS_PER_SOL, PublicKey, SystemProgram, Transaction } from "@solana/web3.js";
import bs58 from "bs58";

/**
 * Gas sponsor (devnet only). The pm-AMM faucet's SOL reserve is currently dry
 * (solSkipped: "reserve"), so new burner wallets get mUSDC but 0 SOL and
 * cannot pay fees. This endpoint lets the builder wallet sponsor 0.05 SOL
 * per visitor wallet, once per day, from a server-side key.
 *
 * The builder key lives ONLY in the server env var PARTYMARKETS_BUILDER_KEY
 * (base58 secret). It is never bundled, never logged, never committed.
 * Without it, this endpoint honestly says so and points at faucet.solana.com.
 * Devnet SOL has $0 value; the daily cap bounds the exposure.
 */

const GRANT_SOL = 0.05;
const GRANTS_PER_DAY = 20;
const grants = new Map<string, number>(); // wallet -> last grant epoch ms
let grantedToday = 0;
let todayKey = new Date().toDateString();

export async function POST(req: Request) {
  try {
    const { wallet } = (await req.json()) as { wallet?: string };
    if (!wallet) return NextResponse.json({ sponsored: false, reason: "Missing wallet address." }, { status: 400 });
    let pubkey: PublicKey;
    try {
      pubkey = new PublicKey(wallet);
    } catch {
      return NextResponse.json({ sponsored: false, reason: "Invalid wallet address." }, { status: 400 });
    }
    const key = process.env.PARTYMARKETS_BUILDER_KEY;
    if (!key) {
      return NextResponse.json({
        sponsored: false,
        reason: "Gas sponsor not configured yet — get devnet SOL at faucet.solana.com (paste your wallet address).",
      });
    }
    const now = Date.now();
    const day = new Date().toDateString();
    if (day !== todayKey) { todayKey = day; grantedToday = 0; }
    if (grantedToday >= GRANTS_PER_DAY) {
      return NextResponse.json({ sponsored: false, reason: "Gas sponsor daily cap reached — try faucet.solana.com." });
    }
    const last = grants.get(pubkey.toBase58()) ?? 0;
    if (now - last < 24 * 3600 * 1000) {
      return NextResponse.json({ sponsored: false, reason: "Already sponsored in the last 24h." });
    }
    const connection = new Connection("https://api.devnet.solana.com", "confirmed");
    const sponsor = Keypair.fromSecretKey(bs58.decode(key.trim()));
    const bal = await connection.getBalance(pubkey);
    if (bal >= GRANT_SOL * LAMPORTS_PER_SOL) {
      return NextResponse.json({ sponsored: false, reason: "Wallet already has enough devnet SOL." });
    }
    const tx = new Transaction().add(
      SystemProgram.transfer({ fromPubkey: sponsor.publicKey, toPubkey: pubkey, lamports: Math.round(GRANT_SOL * LAMPORTS_PER_SOL) }),
    );
    const sig = await connection.sendTransaction(tx, [sponsor], { skipPreflight: false });
    await connection.confirmTransaction(sig, "confirmed");
    grants.set(pubkey.toBase58(), now);
    grantedToday += 1;
    return NextResponse.json({ sponsored: true, sol: GRANT_SOL, signature: sig });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return NextResponse.json({ sponsored: false, reason: `Sponsor failed: ${msg.slice(0, 200)}` }, { status: 500 });
  }
}
