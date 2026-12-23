import type { DefaultSession } from "next-auth";

declare module "next-auth" {
  interface Session {
    user: { id: string } & DefaultSession["user"];
    /** Numéro de version de session du jeton, comparé au compte par currentAccount (src/lib/session.ts). */
    sv?: number;
  }
}
