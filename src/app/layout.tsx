import type { Metadata, Viewport } from "next";
import { Open_Sans, Poppins } from "next/font/google";
import "./globals.css";

const body = Open_Sans({ subsets: ["latin"], variable: "--font-body" });
const head = Poppins({ subsets: ["latin"], variable: "--font-head", weight: ["500", "600", "700"] });

export const metadata: Metadata = {
  title: { default: "IsoTeams", template: "%s · IsoTeams" },
  description: "IsoTeams réunit les échanges et les fichiers de chaque pôle Isocom.",
  applicationName: "IsoTeams",
  appleWebApp: { capable: true, title: "IsoTeams", statusBarStyle: "default" },
};

export const viewport: Viewport = { themeColor: "#1e3151" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr" className={`${body.variable} ${head.variable}`}>
      <body>{children}</body>
    </html>
  );
}
