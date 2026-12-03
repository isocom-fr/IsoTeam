import Link from "next/link";
import { signupOpen } from "@/lib/session";
import { signup } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";

export const metadata = { title: "Créer un compte" };

export default function SignupPage() {
  if (!signupOpen())
    return (
      <>
        <h1 className="font-display text-2xl font-bold text-navy">Inscription fermée</h1>
        <p className="mb-6 mt-2 text-sm text-muted">Les comptes IsoTeams sont créés par un administrateur. Contactez-le pour obtenir vos identifiants.</p>
        <Link href="/login" className="btn btn-primary w-full">Se connecter</Link>
      </>
    );
  return (
    <>
      <h1 className="font-display text-2xl font-bold text-navy">Créer votre compte</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Ensuite, créez une équipe ou rejoignez celle de votre pôle.</p>
      <ActionForm action={signup} className="space-y-4">
        <div>
          <label className="label" htmlFor="name">Nom complet</label>
          <input className="input" id="name" name="name" autoComplete="name" required />
        </div>
        <div>
          <label className="label" htmlFor="email">Adresse e-mail professionnelle</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Mot de passe</label>
          <input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          <p className="mt-1 text-xs text-muted">8 caractères minimum.</p>
        </div>
        <SubmitButton className="btn btn-primary w-full" pendingText="Création…">Créer mon compte</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-muted">
        Déjà un compte ? <Link className="font-semibold text-navy hover:underline" href="/login">Se connecter</Link>
      </p>
    </>
  );
}
