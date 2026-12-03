import Link from "next/link";
import { signupOpen } from "@/lib/session";
import { Suspense } from "react";
import { login, loginWithGoogle } from "@/lib/actions";
import { googleEnabled } from "@/auth";
import { ActionForm, SubmitButton } from "@/components/client/forms";

export const metadata = { title: "Connexion" };

const GOOGLE_ERRORS: Record<string, string> = {
  "google-inconnu": "Ce compte Google n’a pas d’accès IsoTeams. Demandez à un administrateur de créer votre compte avec cette adresse.",
  "google-domaine": "Utilisez votre compte Google Workspace professionnel.",
  "google-non-verifie": "L’adresse de ce compte Google n’est pas vérifiée.",
};

function GoogleMark() {
  return (
    <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
      <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.4-.4-3.5z" />
      <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z" />
      <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-7.9l-6.5 5C9.5 39.6 16.2 44 24 44z" />
      <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3c-.8 2.2-2.2 4.2-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.4-.4-3.5z" />
    </svg>
  );
}

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const demo = sp.demo === "1";
  const next = typeof sp.next === "string" ? sp.next : "/teams";
  const erreur = typeof sp.erreur === "string" ? GOOGLE_ERRORS[sp.erreur] : null;
  return (
    <>
      {erreur && <p role="alert" className="mb-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">{erreur}</p>}
      {googleEnabled && (
        <>
          <form action={loginWithGoogle}>
            <input type="hidden" name="next" value={next} />
            <SubmitButton className="btn btn-outline w-full justify-center gap-2" pendingText="Redirection vers Google…">
              <GoogleMark /> Se connecter avec Google Workspace
            </SubmitButton>
          </form>
          <div className="my-5 flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />ou avec un mot de passe<span className="h-px flex-1 bg-line" /></div>
        </>
      )}
      {demo && (
        <p className="mb-4 rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand">
          Compte de démonstration prérempli. Mot de passe : <code className="font-semibold">isoteams-demo</code>
        </p>
      )}
      <ActionForm action={login} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <div>
          <label className="label" htmlFor="email">Adresse e-mail</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required defaultValue={demo ? "camille@isoteams.dev" : ""} />
        </div>
        <div>
          <label className="label" htmlFor="password">Mot de passe</label>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required defaultValue={demo ? "isoteams-demo" : ""} />
        </div>
        <SubmitButton className="btn btn-primary w-full" pendingText="Connexion…">Se connecter</SubmitButton>
      </ActionForm>
    </>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <>
      <h1 className="font-display text-2xl font-bold text-navy">Bon retour</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Connectez-vous pour retrouver les échanges de vos équipes.</p>
      <Suspense fallback={<div className="h-48" />}>
        <LoginForm searchParams={props.searchParams} />
      </Suspense>
      <p className="mt-6 text-center text-sm text-muted">
        {signupOpen() ? (
          <>Pas encore de compte ? <Link className="font-semibold text-navy hover:underline" href="/signup">Créer un compte</Link></>
        ) : (
          "Pas encore de compte ? Demandez-le à votre administrateur IsoTeams."
        )}
      </p>
      <p className="mt-2 text-center text-xs text-muted">
        Simple visite ? <Link className="text-navy hover:underline" href="/login?demo=1">Utiliser le compte de démonstration</Link>
      </p>
    </>
  );
}
