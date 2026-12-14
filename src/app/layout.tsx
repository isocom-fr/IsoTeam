import type { Metadata, Viewport } from "next";
import { Open_Sans, Poppins } from "next/font/google";
import "./globals.css";
import { themeBootScript } from "@/lib/theme";

const body = Open_Sans({ subsets: ["latin"], variable: "--font-body" });
const head = Poppins({ subsets: ["latin"], variable: "--font-head", weight: ["500", "600", "700"] });

export const metadata: Metadata = {
  title: { default: "IsoTeams", template: "%s · IsoTeams" },
  description: "IsoTeams réunit les échanges et les fichiers de chaque pôle Isocom.",
  applicationName: "IsoTeams",
  appleWebApp: { capable: true, title: "IsoTeams", statusBarStyle: "default" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#1e304f" },
    { media: "(prefers-color-scheme: dark)", color: "#16243d" },
  ],
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    // suppressHydrationWarning : la classe .dark est posée par le script avant l'affichage.
    <html lang="fr" className={`${body.variable} ${head.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
