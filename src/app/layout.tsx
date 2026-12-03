import type { Metadata, Viewport } from "next";
import { Manrope, Fraunces } from "next/font/google";
import "./globals.css";

const body = Manrope({ subsets: ["latin"], variable: "--font-body" });
const head = Fraunces({ subsets: ["latin"], variable: "--font-head", weight: ["600", "700"] });

export const metadata: Metadata = {
  title: { default: "IsoTeams", template: "%s · IsoTeams" },
  description: "IsoTeams keeps every team's conversations and files under one roof.",
};

export const viewport: Viewport = { themeColor: "#12302e" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${body.variable} ${head.variable}`}>
      <body>{children}</body>
    </html>
  );
}
