import Link from "next/link";
import { Suspense } from "react";
import { auth } from "@/auth";
import { Logo, LogoMark } from "@/components/logo";
import { signupOpen } from "@/lib/session";

async function HeaderCta() {
  const session = await auth();
  return session?.user ? (
    <Link href="/teams" className="btn btn-primary">Ouvrir IsoTeams</Link>
  ) : (
    <div className="flex items-center gap-2">
      <Link href="/login" className="btn btn-ghost">Se connecter</Link>
      {signupOpen() && <Link href="/signup" className="btn btn-primary hidden sm:inline-flex">Créer un compte</Link>}
    </div>
  );
}

const FEATURES = [
  { title: "Une équipe par pôle", body: "Production, PAO, expéditions, commercial : chaque pôle a son espace et ses canaux, un par flux de travail." },
  { title: "Des fils de discussion clairs", body: "Chaque publication a un objet et ses réponses restent attachées. Un BAT, une commande, un fil." },
  { title: "Les fichiers au bon endroit", body: "Les fichiers joints atterrissent dans la bibliothèque du canal, et la recherche les retrouve dans toutes vos équipes." },
];

export default function Landing() {
  return (
    <div className="min-h-dvh bg-white">
      <header className="mx-auto flex max-w-6xl items-center justify-between px-4 py-5 sm:px-6">
        <Logo />
        <Suspense fallback={<div className="h-9 w-40" />}>
          <HeaderCta />
        </Suspense>
      </header>

      <main>
        <section className="mx-auto grid max-w-6xl items-center gap-10 px-4 py-10 sm:px-6 md:grid-cols-[1.05fr_1fr] md:py-16">
          <div>
            <p className="mb-4 inline-flex items-center gap-2 rounded-full bg-coral-50 px-3 py-1 text-xs font-semibold text-coral-700">
              <span className="h-1.5 w-1.5 rounded-full bg-coral" /> L’espace de travail des équipes Isocom
            </p>
            <h1 className="font-display text-4xl font-bold leading-[1.1] text-navy sm:text-5xl">
              Tous vos échanges et vos fichiers, <span className="text-coral">au même endroit.</span>
            </h1>
            <p className="mt-5 max-w-xl text-base text-muted sm:text-lg">
              IsoTeams réunit les équipes, les canaux, les fils de discussion et les fichiers de chaque pôle. Fini les BAT perdus dans les e-mails.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link href="/login?demo=1" className="btn btn-primary px-5 py-2.5 text-base">Essayer la démo</Link>
              {signupOpen() ? (
                <Link href="/signup" className="btn btn-outline px-5 py-2.5 text-base">Créer un compte</Link>
              ) : (
                <Link href="/login" className="btn btn-outline px-5 py-2.5 text-base">Se connecter</Link>
              )}
            </div>
          </div>
          <div aria-hidden="true" className="overflow-hidden rounded-xl border border-line bg-paper shadow-2xl">
            <div className="flex h-8 items-center gap-2 bg-navy px-3">
              <LogoMark size={18} onDark />
              <span className="h-4 flex-1 rounded bg-white/15" />
            </div>
            <div className="flex text-[11px]">
              <div className="w-11 space-y-3 border-r border-line bg-[#ebebeb] py-3">
                {[0, 1, 2].map((i) => <span key={i} className={`mx-auto block h-5 w-5 rounded ${i === 1 ? "bg-navy" : "bg-black/15"}`} />)}
              </div>
              <div className="w-40 space-y-1 border-r border-line bg-panel p-2.5">
                <p className="mb-1 font-semibold text-navy">Équipes</p>
                <p className="font-semibold uppercase text-text/80">Flux de production</p>
                {["Général", "Flux commandes Numérique", "Flux commandes Badges", "Retours clients"].map((c, i) => (
                  <p key={c} className={`truncate rounded px-1.5 py-1 ${i === 1 ? "bg-white font-semibold text-navy shadow-sm" : "text-muted"}`}>{c}</p>
                ))}
              </div>
              <div className="flex-1 space-y-2 p-3">
                <div className="rounded-md bg-white p-2.5 shadow-sm">
                  <p className="mb-1 flex items-center gap-1.5"><span className="h-5 w-5 rounded-full bg-coral" /><b>Julie</b> <span className="text-muted">09:12</span></p>
                  <p className="font-display text-[12px] font-semibold">BAT · Mugs x 50 + gourdes x 30</p>
                  <p className="text-muted">Peux-tu préparer le BAT pour cette commande ?</p>
                  <div className="mt-2 border-t border-line pt-2">
                    <p><b>Hugo</b> : <span className="font-semibold text-coral-700">Julie</span>, BAT dispo</p>
                  </div>
                  <span className="mt-1.5 inline-block rounded-full border border-line px-1.5">👍 2</span>
                </div>
                <div className="h-14 rounded-md bg-white shadow-sm" />
              </div>
            </div>
          </div>
        </section>

        <section className="bg-paper py-14">
          <div className="mx-auto grid max-w-6xl gap-4 px-4 sm:px-6 md:grid-cols-3">
            {FEATURES.map((f) => (
              <div key={f.title} className="rounded-lg border-t-4 border-coral bg-white p-6 shadow-sm">
                <h2 className="font-display text-base font-semibold text-navy">{f.title}</h2>
                <p className="mt-2 text-sm text-muted">{f.body}</p>
              </div>
            ))}
          </div>
        </section>
      </main>
      <footer className="bg-navy py-6 text-center text-xs text-white/70">IsoTeams · Isocom, objets et textiles</footer>
    </div>
  );
}
