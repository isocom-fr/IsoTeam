import Link from "next/link";
import { signupOpen } from "@/lib/session";
import { Suspense } from "react";
import { login } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";

export const metadata = { title: "Connexion" };

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const demo = sp.demo === "1";
  const next = typeof sp.next === "string" ? sp.next : "/teams";
  return (
    <>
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
