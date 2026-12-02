import type { Metadata } from "next";
import { Geist, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Nav from "@/components/Nav";
import Disclaimer from "@/components/Disclaimer";

const geist = Geist({ subsets: ["latin"], variable: "--font-geist-sans" });
const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-jetbrains-mono",
  weight: ["400", "500"],
});

export const metadata: Metadata = {
  title: "TradeMate — Crypto Analyser, Paper Trading & Copy Trading",
  description: "Analyse crypto with a 0-100 score, practise with $10,000 virtual money, and follow paper trading strategies. Research tool, not financial advice. No live trading.",
  icons: { icon: "/trademate-icon.svg" },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${geist.variable} ${jetbrainsMono.variable}`}>
      <body className="min-h-screen bg-page font-sans text-ink">
        <Nav />
        <main>{children}</main>
        <Disclaimer />
      </body>
    </html>
  );
}
