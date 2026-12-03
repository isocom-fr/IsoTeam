import Link from "next/link";
import { signup } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";

export const metadata = { title: "Create account" };

export default function SignupPage() {
  return (
    <>
      <h1 className="font-display text-2xl font-bold text-ink">Make yourself at home</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Create an account, then start a team or join one.</p>
      <ActionForm action={signup} className="space-y-4">
        <div>
          <label className="label" htmlFor="name">Full name</label>
          <input className="input" id="name" name="name" autoComplete="name" required />
        </div>
        <div>
          <label className="label" htmlFor="email">Work email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="new-password" minLength={8} required />
          <p className="mt-1 text-xs text-muted">At least 8 characters.</p>
        </div>
        <SubmitButton className="btn btn-primary w-full" pendingText="Creating…">Create account</SubmitButton>
      </ActionForm>
      <p className="mt-6 text-center text-sm text-muted">
        Already have an account? <Link className="font-semibold text-brand hover:underline" href="/login">Sign in</Link>
      </p>
    </>
  );
}
