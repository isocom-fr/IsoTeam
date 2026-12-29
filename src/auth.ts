import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { extraScopes, offlineParams, storeGoogleToken } from "@/lib/google-calendar";
import { forgetMailUnread } from "@/lib/gmail";
import { clientIp, recentFailures, recordFailure, slowdownMs } from "@/lib/login-guard";

/** Trop d'essais de connexion (audit du 23/12/2026) : message distinct sur l'écran de connexion. */
export class TooManyAttempts extends CredentialsSignin {
  code = "trop-essais";
}

/** Hachage factice comparé quand le compte n'existe pas : même durée de réponse (audit du 23/12/2026). */
const DUMMY_HASH = bcrypt.hashSync("isoteams-compte-inexistant", 10);

const credentialsSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

/** SSO Google Workspace : actif si AUTH_GOOGLE_ID et AUTH_GOOGLE_SECRET sont définis. */
export const googleEnabled = Boolean(process.env.AUTH_GOOGLE_ID && process.env.AUTH_GOOGLE_SECRET);
/** Domaine Workspace autorisé (ex. iso-com.fr). Vide = tout compte Google vérifié dont l'adresse existe dans IsoTeams. */
const workspaceDomain = process.env.GOOGLE_WORKSPACE_DOMAIN?.trim().toLowerCase() || null;

export const { handlers, auth, signIn, signOut } = NextAuth({
  session: { strategy: "jwt" },
  pages: { signIn: "/login" },
  providers: [
    Credentials({
      credentials: { email: {}, password: {} },
      async authorize(raw, request) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) throw new CredentialsSignin();
        const email = parsed.data.email.toLowerCase();
        const ip = clientIp(request);
        const fails = await recentFailures(email, ip);
        if (fails.blocked) throw new TooManyAttempts();
        const user = await db.user.findUnique({ where: { email } });
        const ok = await bcrypt.compare(parsed.data.password, user?.passwordHash ?? DUMMY_HASH);
        if (!user || !user.active || !ok) {
          await recordFailure(email, ip, !!user);
          // L'adresse IP du bureau est partagée : elle ne ralentit qu'à partir de 20 échecs.
          const wait = slowdownMs(Math.max(fails.byEmail, fails.byIp - 15) + 1);
          if (wait) await new Promise((r) => setTimeout(r, wait));
          return null;
        }
        return { id: user.id, name: user.name, email: user.email };
      },
    }),
    ...(googleEnabled
      ? [
          Google({
            authorization: {
              params: {
                prompt: "select_account",
                ...(workspaceDomain ? { hd: workspaceDomain } : {}),
                // Agenda et compteur de mails : accès hors ligne pour les lire sans reconnexion.
                ...offlineParams(),
              },
            },
          }),
        ]
      : []),
  ],
  callbacks: {
    // Google : pas de création automatique. Le compte doit exister (créé par un admin) et être actif.
    async signIn({ account, profile }) {
      if (account?.provider !== "google") return true;
      const email = profile?.email?.toLowerCase();
      if (!email || !profile?.email_verified) return "/login?erreur=google-non-verifie";
      if (workspaceDomain && (String(profile.hd ?? "").toLowerCase() !== workspaceDomain || !email.endsWith(`@${workspaceDomain}`))) {
        return "/login?erreur=google-domaine";
      }
      const user = await db.user.findUnique({ where: { email } });
      if (!user || !user.active) return "/login?erreur=google-inconnu";
      return true;
    },
    async jwt({ token, user, account, profile }) {
      if (account?.provider === "google") {
        // Sans adaptateur, user.id est l'identifiant Google : on le remplace par l'id IsoTeams.
        const u = profile?.email ? await db.user.findUnique({ where: { email: profile.email.toLowerCase() } }) : null;
        if (u) {
          token.uid = u.id;
          token.sv = u.sessionVersion;
          if (extraScopes().length) {
            await storeGoogleToken(u.id, account).catch((e) => console.error("Jeton Google non enregistré", e));
            forgetMailUnread(u.id);
          }
        }
      } else if (user?.id) {
        token.uid = user.id;
        token.sv = (await db.user.findUnique({ where: { id: user.id }, select: { sessionVersion: true } }))?.sessionVersion ?? 0;
      }
      // Session existante : le numéro de version est comparé au compte par currentAccount (src/lib/session.ts),
      // dans la même lecture que le compte lui-même (audit React du 23/12/2026 : une requête en base de moins).
      return token;
    },
    session({ session, token }) {
      if (token.uid && session.user) session.user.id = token.uid as string;
      // Sessions ouvertes avant les numéros de version : 0.
      session.sv = (token.sv as number | undefined) ?? 0;
      return session;
    },
  },
});
