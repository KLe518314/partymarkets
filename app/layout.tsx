import type { Metadata } from "next";
import "./globals.css";
import BurnerBar from "../components/BurnerBar";

export const metadata: Metadata = {
  title: "PartyMarkets — one sentence opens a prediction market for your friends",
  description:
    "Type one sentence, fund it together, trade YES/NO. Built on the pm-AMM on Solana devnet. Play money only — $0 real value.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main>
          <div className="topbar">
            <a className="logo" href="/">🎲 Party<span>Markets</span></a>
            <span className="muted small">Solana devnet · pm-AMM · play money only</span>
          </div>
          <BurnerBar />
          {children}
          <footer className="muted small" style={{ marginTop: 48 }}>
            <p>
              Devnet only. Test mUSDC has no value. pm-AMM on mainnet is an unaudited proof of
              concept with centralised resolution — PartyMarkets does not touch mainnet.
              Market creators resolve their own markets after expiry and must link a public
              source; a 7-day dispute window applies. No leverage, no yield promises.
            </p>
          </footer>
        </main>
      </body>
    </html>
  );
}
