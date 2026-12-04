import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { db } from "@/lib/db";
import { CALENDAR_SCOPE, calendarEnabled, storeGoogleToken } from "@/lib/google-calendar";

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
      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) throw new CredentialsSignin();
        const user = await db.user.findUnique({ where: { email: parsed.data.email.toLowerCase() } });
        if (!user || !user.active) return null;
        const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!ok) return null;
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
                // Agenda : accès hors ligne pour lire l'agenda sans reconnexion.
                ...(calendarEnabled()
                  ? { scope: `openid email profile ${CALENDAR_SCOPE}`, access_type: "offline", include_granted_scopes: "true" }
                  : {}),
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
          if (calendarEnabled()) await storeGoogleToken(u.id, account).catch((e) => console.error("Jeton agenda non enregistré", e));
        }
      } else if (user?.id) {
        token.uid = user.id;
      }
      return token;
    },
    session({ session, token }) {
      if (token.uid && session.user) session.user.id = token.uid as string;
      return session;
    },
  },
});
