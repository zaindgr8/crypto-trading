import type { Metadata } from "next";
import "./globals.css";
import Nav from "@/components/Nav";
import Disclaimer from "@/components/Disclaimer";

export const metadata: Metadata = {
  title: "TradeMate — Crypto Analyser, Paper Trading & Copy Trading",
  description: "Analyse crypto with a 0-100 score, practise with $10,000 virtual money, and follow paper trading strategies. Research tool, not financial advice. No live trading.",
  icons: { icon: "/trademate-icon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-950 text-zinc-100">
        <Nav />
        <main>{children}</main>
        <Disclaimer />
      </body>
    </html>
  );
}
