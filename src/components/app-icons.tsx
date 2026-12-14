import type { SVGProps } from "react";
import { Calendar, ChartColumn, Cog, Factory, FileText, Folder, Globe, Link, ListChecks, Mail, Package, Phone, SquareKanban, Truck, type LucideProps } from "lucide-react";

type P = SVGProps<SVGSVGElement>;

/**
 * Icônes proposées pour les raccourcis de la barre latérale.
 * Jeu Lucide (SVG dessinés sur une grille de 24 px, traits de 2 px) : affichées en 24 px, elles restent nettes.
 */
type L = React.ComponentType<LucideProps>;
const lucide = (I: L) => {
  function LucideIcon(p: P) {
    return <I size={24} strokeWidth={2} aria-hidden {...(p as LucideProps)} />;
  }
  return LucideIcon;
};
export const APP_ICONS: Record<string, { label: string; svg: (p: P) => React.ReactElement }> = {
  mail: { label: "Mail", svg: lucide(Mail) },
  tasks: { label: "Tâches (tableau)", svg: lucide(SquareKanban) },
  checklist: { label: "Liste à cocher", svg: lucide(ListChecks) },
  factory: { label: "Production (usine)", svg: lucide(Factory) },
  gear: { label: "Engrenage", svg: lucide(Cog) },
  box: { label: "Stock (carton)", svg: lucide(Package) },
  calendar: { label: "Agenda", svg: lucide(Calendar) },
  drive: { label: "Dossier / Drive", svg: lucide(Folder) },
  doc: { label: "Document", svg: lucide(FileText) },
  chart: { label: "Graphique", svg: lucide(ChartColumn) },
  truck: { label: "Livraison", svg: lucide(Truck) },
  phone: { label: "Téléphone", svg: lucide(Phone) },
  globe: { label: "Site web", svg: lucide(Globe) },
  link: { label: "Lien", svg: lucide(Link) },
};

export function AppIcon({ icon, iconUrl, size = 24 }: { icon: string; iconUrl?: string | null; size?: number }) {
  if (iconUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={iconUrl} alt="" width={size} height={size} className="object-contain" style={{ width: size, height: size }} />;
  const I = (APP_ICONS[icon] ?? APP_ICONS.link).svg;
  return <I width={size} height={size} />;
}

export type AppLinkData = { id: string; label: string; url: string; icon: string; iconUrl: string | null };
