import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@/auth";
import { Logo, LogoMark } from "@/components/logo";

async function HeaderCta() {
  const session = await auth();
  return session?.user ? (
    <Link href="/teams" className="btn btn-primary">Open IsoTeams</Link>
  ) : (
    <div className="flex items-center gap-2">
      <Link href="/login" className="btn btn-ghost">Sign in</Link>
      <Link href="/signup" className="btn btn-primary">Get started</Link>
    </div>
  );
}

const FEATURES = [
  { title: "Teams that feel like a place", body: "Give each group its own home with channels for every topic, so the right people see the right conversation." },
  { title: "Conversations, not noise", body: "Every post starts a thread. Replies stay attached, so catching up after a day off takes minutes." },
  { title: "Files where the work happens", body: "Drop a file into a channel and it lands in that channel's library, searchable across every team you're in." },
];

export default function Landing() {
  return (
    <div className="min-h-dvh bg-paper">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <Suspense fallback={<div className="h-9 w-40" />}>
          <HeaderCta />
        </Suspense>
      </header>

      <main className="mx-auto max-w-6xl px-4 sm:px-6">
        <section className="grid items-center gap-10 py-10 md:grid-cols-[1.1fr_1fr] md:py-20">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-ember-soft px-3 py-1 text-xs font-semibold text-ember">
              <span className="h-1.5 w-1.5 rounded-full bg-ember" /> Your team, under one roof
            </p>
            <h1 className="font-display text-4xl font-bold leading-[1.08] text-ink sm:text-6xl">
              Bring your people<br className="hidden sm:block" /> and their work together.
            </h1>
            <p className="mt-5 max-w-xl text-lg text-muted">
              IsoTeams gives every team a shared home: channels for each topic, threaded conversations, and one library for the files you pass around.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/signup" className="btn btn-primary px-5 py-2.5 text-base">Create your team</Link>
              <Link href="/login?demo=1" className="btn btn-outline px-5 py-2.5 text-base">Try the demo workspace</Link>
            </div>
          </div>
          <div aria-hidden="true" className="relative">
            <div className="absolute -inset-6 -z-0 rounded-[2rem] bg-brand-soft" />
            <div className="relative overflow-hidden rounded-2xl border border-line bg-white shadow-xl">
              <div className="flex">
                <div className="flex w-12 flex-col items-center gap-3 bg-ink py-4">
                  <LogoMark size={26} />
                  <span className="h-7 w-7 rounded-lg bg-white/15" />
                  <span className="h-7 w-7 rounded-lg bg-white/10" />
                </div>
                <div className="w-36 border-r border-line bg-paper p-3 text-xs">
                  <p className="mb-2 font-display font-bold text-ink">Northwind Studio</p>
                  {["General", "design-crit", "launch-q1", "random"].map((c, i) => (
                    <p key={c} className={`mb-1 rounded px-2 py-1 ${i === 2 ? "bg-white font-semibold text-brand" : "text-muted"}`}># {c}</p>
                  ))}
                </div>
                <div className="flex-1 space-y-3 p-4">
                  {[
                    ["#C2522D", "Amara Osei", "Final copy for the launch email is in. Can someone sanity-check the subject line?"],
                    ["#4B4FB8", "Lucas Ferreira", "Looks great. Attached the hero images in two crops."],
                  ].map(([c, n, t]) => (
                    <div key={n} className="rounded-lg border border-line p-3">
                      <div className="mb-1 flex items-center gap-2">
                        <span className="h-6 w-6 rounded-full" style={{ background: c }} />
                        <span className="text-xs font-semibold">{n}</span>
                      </div>
                      <p className="text-xs text-muted">{t}</p>
                    </div>
                  ))}
                  <div className="flex gap-2">
                    <span className="h-10 w-16 rounded-md bg-gradient-to-br from-ember/70 to-ember-soft" />
                    <span className="h-10 w-16 rounded-md bg-gradient-to-br from-brand/70 to-brand-soft" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-4 pb-20 md:grid-cols-3">
          {FEATURES.map((f) => (
            <div key={f.title} className="card p-6">
              <h2 className="font-display text-lg font-semibold text-ink">{f.title}</h2>
              <p className="mt-2 text-sm text-muted">{f.body}</p>
            </div>
          ))}
        </section>
      </main>
      <footer className="border-t border-line py-6 text-center text-xs text-muted">IsoTeams · a place for your people</footer>
    </div>
  );
}
