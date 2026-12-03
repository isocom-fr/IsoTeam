import Link from "next/link";
import { Suspense } from "react";
import { login } from "@/lib/actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";

export const metadata = { title: "Sign in" };

async function LoginForm({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  const sp = await searchParams;
  const demo = sp.demo === "1";
  const next = typeof sp.next === "string" ? sp.next : "/teams";
  return (
    <>
      {demo && (
        <p className="mb-4 rounded-lg bg-brand-soft px-3 py-2 text-sm text-brand">
          Demo account filled in. Password: <code className="font-semibold">isoteams-demo</code>
        </p>
      )}
      <ActionForm action={login} className="space-y-4">
        <input type="hidden" name="next" value={next} />
        <div>
          <label className="label" htmlFor="email">Email</label>
          <input className="input" id="email" name="email" type="email" autoComplete="email" required defaultValue={demo ? "maya@isoteams.dev" : ""} />
        </div>
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input className="input" id="password" name="password" type="password" autoComplete="current-password" required defaultValue={demo ? "isoteams-demo" : ""} />
        </div>
        <SubmitButton className="btn btn-primary w-full" pendingText="Signing in…">Sign in</SubmitButton>
      </ActionForm>
    </>
  );
}

export default function LoginPage(props: PageProps<"/login">) {
  return (
    <>
      <h1 className="font-display text-2xl font-bold text-ink">Welcome back</h1>
      <p className="mb-6 mt-1 text-sm text-muted">Sign in to pick up where your team left off.</p>
      <Suspense fallback={<div className="h-48" />}>
        <LoginForm searchParams={props.searchParams} />
      </Suspense>
      <p className="mt-6 text-center text-sm text-muted">
        New here? <Link className="font-semibold text-brand hover:underline" href="/signup">Create an account</Link>
      </p>
      <p className="mt-2 text-center text-xs text-muted">
        Just looking? <Link className="text-brand hover:underline" href="/login?demo=1">Use the demo account</Link>
      </p>
    </>
  );
}
