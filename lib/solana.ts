import { Connection, PublicKey } from "@solana/web3.js";
import { PmAmmClient } from "@pm-amm/sdk";

/**
 * PartyMarkets runs on Solana DEVNET only. Real money never touches this app:
 * the pm-AMM program is unaudited on mainnet and resolution is centralised,
 * so the whole product — demo, judging, traction — stays on devnet test money.
 */
export const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
export const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ"); // devnet mock USDC, 6 dp
export const FAUCET_URL = "https://pm-amm-devnet.vercel.app/api/faucet";
export const REFERENCE_APP = "https://pm-amm-devnet.vercel.app";

/**
 * RPC endpoint for browser Connections.
 *
 * In the browser this is the same-origin /api/rpc proxy, so the Helius key
 * stays server-side. web3.js 1.99's Connection constructor rejects a bare
 * relative URL ("Endpoint URL must start with http: or https:"), so the
 * absolute same-origin URL is built from window.location.origin.
 *
 * During server rendering no RPC request is ever made (calls happen in
 * effects/callbacks), but the constructor still runs — so on the server this
 * returns the public devnet endpoint as a never-called placeholder.
 */
export function rpcUrl(): string {
  if (typeof window !== "undefined") return `${window.location.origin}/api/rpc`;
  return "https://api.devnet.solana.com";
}

export function getConnection(): Connection {
  return new Connection(rpcUrl(), "confirmed");
}

export function readOnlyClient(connection?: Connection): PmAmmClient {
  return PmAmmClient.readOnly(connection ?? getConnection(), PROGRAM_ID, USDC_MINT);
}

export function shortAddr(addr: string, n = 4): string {
  return addr.length > 2 * n + 3 ? `${addr.slice(0, n)}…${addr.slice(-n)}` : addr;
}

export function solscanTx(sig: string): string {
  return `https://solscan.io/tx/${sig}?cluster=devnet`;
}

export function solscanAccount(addr: string): string {
  return `https://solscan.io/account/${addr}?cluster=devnet`;
}

/** Name shown on-chain. pm-AMM enforces 1..64 bytes. */
export function partyName(name: string): string {
  const clean = name.trim().replace(/\s+/g, " ");
  return clean.slice(0, 64) || "PartyMarkets party";
}
