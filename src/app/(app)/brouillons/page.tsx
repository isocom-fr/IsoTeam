import { DraftsView } from "@/components/client/drafts-view";

export const metadata = { title: "Brouillons" };

/** Vue rapide « Brouillons » : les brouillons de cet appareil (gardés dans le navigateur). */
export default function DraftsPage() {
  return (
    <div className="mx-auto w-full max-w-2xl space-y-4 p-4 sm:p-8">
      <div>
        <h1 className="font-display text-xl font-bold text-navy">Brouillons</h1>
        <p className="mt-1 text-sm text-muted">
          Les brouillons sont propres à cet appareil et à ce navigateur : ceux tapés sur un autre ordinateur ou sur votre téléphone n’apparaissent pas ici. Ils sont effacés après 30 jours et à la déconnexion.
        </p>
      </div>
      <DraftsView />
    </div>
  );
}
