import { Suspense } from "react";
import { requireAdmin } from "@/lib/session";
import { getLogo } from "@/lib/branding";
import { adminResetLogo, adminSetLogo } from "@/lib/admin-actions";
import { ActionForm, ConfirmAction, SubmitButton } from "@/components/client/forms";
import { LogoMark } from "@/components/logo";
import { PageSkeleton } from "@/components/ui";

export const metadata = { title: "Apparence · Administration" };

async function Appearance() {
  await requireAdmin();
  const logo = await getLogo();
  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-8">
      <section className="card space-y-4 p-5">
        <div>
          <h3 className="font-semibold">Logo de la barre du haut</h3>
          <p className="text-sm text-muted">Remplace le logo IsoTeams en haut à gauche, pour tout le monde. Le logo est affiché sur fond bleu marine, 32 pixels de haut : préférez une version claire ou à fond transparent.</p>
        </div>
        <div>
          <p className="label">Aperçu</p>
          <div className="flex h-12 items-center gap-2 rounded-md bg-navy px-3 text-white">
            {logo ? (
              // eslint-disable-next-line @next/next/no-img-element -- logo libre, dimensions inconnues
              <img src={`/api/logo?v=${logo.v}`} alt="Logo actuel" className="h-8 w-auto max-w-[180px] object-contain" />
            ) : (
              <>
                <LogoMark size={28} onDark />
                <span className="font-display text-[17px] font-bold tracking-tight">Iso<span className="text-coral">Teams</span></span>
              </>
            )}
          </div>
        </div>
        <ActionForm action={adminSetLogo} className="space-y-2" resetOnOk>
          <label className="label" htmlFor="logo">Nouveau logo (PNG, JPEG, WebP ou SVG, 512 Ko au plus)</label>
          <input id="logo" name="logo" type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" required className="block w-full text-sm" />
          <div className="flex justify-end">
            <SubmitButton className="btn btn-primary" pendingText="Envoi…">Enregistrer le logo</SubmitButton>
          </div>
        </ActionForm>
        {logo && (
          <div className="flex items-center justify-between gap-3 border-t border-line pt-4">
            <p className="text-sm text-muted">Revenir au logo IsoTeams d’origine.</p>
            <ConfirmAction action={adminResetLogo} confirmText="Revenir au logo IsoTeams d’origine ?" className="btn btn-outline">Logo d’origine</ConfirmAction>
          </div>
        )}
      </section>
    </div>
  );
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <Appearance />
    </Suspense>
  );
}
