// PartyMarkets seed script — creates the demo parties on Solana devnet.
// Run ONLY after the builder wallet has devnet SOL:
//   WALLET=../verify/pm-amm-quickstart/devnet-wallet2.json node scripts/seed.cjs
// Needs ~0.2 SOL (each create is ~0.04 SOL) + mUSDC from the pm-AMM faucet.
// Commit windows are short (180 s) so the script can launch the vaults in
// one run; the markets themselves live 7 days. Writes seed.json (public
// addresses only — never a secret key).
//
// If the builder wallet has < 0.2 SOL the script exits with instructions
// instead of half-creating parties. Get devnet SOL at faucet.solana.com.

const fs = require("fs");
const { Connection, Keypair, PublicKey, LAMPORTS_PER_SOL } = require("@solana/web3.js");
const { AnchorProvider, Wallet } = require("@anchor-lang/core");
const { PmAmmClient } = require("@pm-amm/sdk");

const RPC = process.env.RPC_URL || "https://api.devnet.solana.com";
const PROGRAM_ID = new PublicKey("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
const USDC_MINT = new PublicKey("3WQ8hCqTNwjrh8WzE2XyoZoUrd1miPcwWfMkmFPUMEWZ");
const WALLET_FILE = process.env.WALLET || "../verify/pm-amm-quickstart/devnet-wallet2.json";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The SDK returns PDAs as base58 strings in some results but its methods
// need PublicKey objects (market.toBuffer). Normalise everywhere.
const pk = (x) => (x instanceof PublicKey ? x : new PublicKey(x));

async function main() {
  const conn = new Connection(RPC, "confirmed");
  const kp = Keypair.fromSecretKey(Uint8Array.from(JSON.parse(fs.readFileSync(WALLET_FILE, "utf8"))));
  console.log(`builder ${kp.publicKey.toBase58()}`);
  const sol = (await conn.getBalance(kp.publicKey)) / LAMPORTS_PER_SOL;
  console.log(`SOL ${sol.toFixed(3)}`);
  if (sol < 0.2) {
    console.error(`\nNeed >= 0.2 devnet SOL to seed (have ${sol.toFixed(3)}). Get it at https://faucet.solana.com — paste ${kp.publicKey.toBase58()} — then re-run. The pm-AMM faucet's SOL reserve is dry (solSkipped: "reserve"), so it cannot help right now.`);
    process.exit(1);
  }
  const provider = new AnchorProvider(conn, new Wallet(kp), { commitment: "confirmed" });
  const client = PmAmmClient.fromProvider(provider, PROGRAM_ID, USDC_MINT);
  const out = { createdAt: new Date().toISOString(), wallet: kp.publicKey.toBase58(), parties: [] };

  // 1. Instant market (resume a market created by a crashed run if given:
  //    RESUME_MARKET_PDA=<base58> RESUME_MARKET_ID=<number>)
  let m1;
  if (process.env.RESUME_MARKET_PDA && process.env.RESUME_MARKET_ID) {
    m1 = { marketId: Number(process.env.RESUME_MARKET_ID), marketPda: process.env.RESUME_MARKET_PDA, signature: "(created by earlier run)" };
    console.log("resuming instant market", JSON.stringify(m1));
  } else {
    m1 = await client.send.createMarket({ name: "Will BTC top $200k by Dec 31?", durationSecs: 7 * 86_400, initialPriceBps: 5000, depositUsdc: 50 });
    console.log("instant market", JSON.stringify(m1));
  }
  out.parties.push({ kind: "market", name: "Will BTC top $200k by Dec 31?", ...m1 });
  await client.send.swap(pk(m1.marketPda), "usdcToYes", 5_000_000, 4_000_000);
  console.log("bought 5 YES on market 1");

  // 2. Crowd vault (commit 180 s, then launch in this run)
  const v = await client.send.createVault({ name: "Will SOL pass $300 in 7 days?", commitDurationSecs: 180, marketDurationSecs: 7 * 86_400, minTotalUsdc: 50 });
  console.log("vault", JSON.stringify(v));
  out.parties.push({ kind: "vault", name: "Will SOL pass $300 in 7 days?", ...v });
  await client.send.vaultCommit(pk(v.vaultPda), "yes", 25);
  await client.send.vaultCommit(pk(v.vaultPda), "no", 25);
  console.log("committed 25 YES + 25 NO to vault (target 50 met)");

  // 3. 1v1 bet vault (commit 180 s, launch + resolve later via the UI)
  const b = await client.send.createBetVault({ name: "Lakers win tonight?", commitDurationSecs: 180, marketDurationSecs: 86_400, minTotal: 10, lpBps: 5000 });
  console.log("bet vault", JSON.stringify(b));
  out.parties.push({ kind: "bet", name: "Lakers win tonight?", ...b });
  await client.send.betCommit(pk(b.betVaultPda), "yes", 10);
  await client.send.betCommit(pk(b.betVaultPda), "no", 10);
  console.log("bet 10 YES + 10 NO (pot 20, odds 50/50)");

  // 4. Multi-outcome group (instant, no vault)
  const g = await client.flows.createGroup({ name: "Who wins the weekend?", legNames: ["Lakers", "Celtics", "Knicks"], durationSecs: 7 * 86_400, budgetPerLegUsdc: 20 });
  console.log("group", JSON.stringify(g));
  out.parties.push({ kind: "group", name: "Who wins the weekend?", ...g });

  // Wait out the 180 s commit windows, then launch both vaults.
  console.log("waiting 190 s for commit windows to close…");
  await sleep(190_000);
  const launched = await client.send.launchVaultMarket(pk(v.vaultPda));
  console.log("launched vault market", JSON.stringify(launched));
  out.parties.push({ kind: "market", name: "Will SOL pass $300 in 7 days? (vault-launched)", ...launched });
  const launchedBet = await client.send.launchBetVault(pk(b.betVaultPda));
  console.log("launched bet market", JSON.stringify(launchedBet));
  out.parties.push({ kind: "market", name: "Lakers win tonight? (bet-launched)", ...launchedBet });

  // Raw reads (verifies display units: totals are raw 6-dp micro units).
  const vaultAcc = await client.fetchVault(pk(v.vaultPda));
  console.log("vault raw yesTotal/noTotal/minTotal:", vaultAcc.yesTotal.toString(), vaultAcc.noTotal.toString(), vaultAcc.minTotal.toString());
  const betAcc = await client.fetchBetVault(pk(b.betVaultPda));
  console.log("bet raw yesTotal/noTotal/minTotal:", betAcc.yesTotal.toString(), betAcc.noTotal.toString(), betAcc.minTotal.toString());

  fs.writeFileSync("./seed.json", JSON.stringify(out, null, 2));
  console.log("wrote seed.json");
}

main().catch((e) => { console.error(e); process.exit(1); });
