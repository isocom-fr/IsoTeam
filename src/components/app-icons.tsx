import type { SVGProps } from "react";

type P = SVGProps<SVGSVGElement>;
const base = (p: P) => ({
  width: 22,
  height: 22,
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.7,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
  "aria-hidden": true,
  ...p,
});

/** Icônes proposées pour les raccourcis de la barre latérale (dessins originaux). */
export const APP_ICONS: Record<string, { label: string; svg: (p: P) => React.ReactElement }> = {
  mail: { label: "Mail", svg: (p) => <svg {...base(p)}><rect x="3" y="5" width="18" height="14" rx="2" /><path d="m3.5 6.5 8.5 6.5 8.5-6.5" /></svg> },
  tasks: { label: "Tâches (tableau)", svg: (p) => <svg {...base(p)}><rect x="3" y="4" width="18" height="16" rx="2" /><path d="M9 4v16M15 4v16" /><path d="M5 8h2M11 8h2M11 11h2M17 8h2" /></svg> },
  checklist: { label: "Liste à cocher", svg: (p) => <svg {...base(p)}><path d="m4 7 1.5 1.5L8 6M4 13l1.5 1.5L8 12M4 19l1.5 1.5L8 18" /><path d="M11 7h9M11 13h9M11 19h9" /></svg> },
  factory: { label: "Production (usine)", svg: (p) => <svg {...base(p)}><path d="M3 20V10l5 3V10l5 3V10l5 3V4h3v16Z" /><path d="M7 17h2M12 17h2M17 17h1" /></svg> },
  gear: { label: "Engrenage", svg: (p) => <svg {...base(p)}><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.9 4.9l2.1 2.1M17 17l2.1 2.1M2 12h3M19 12h3M4.9 19.1 7 17M17 7l2.1-2.1" /></svg> },
  box: { label: "Stock (carton)", svg: (p) => <svg {...base(p)}><path d="M3 7.5 12 3l9 4.5v9L12 21l-9-4.5Z" /><path d="M3 7.5 12 12l9-4.5M12 12v9" /></svg> },
  calendar: { label: "Agenda", svg: (p) => <svg {...base(p)}><rect x="3" y="5" width="18" height="16" rx="2" /><path d="M3 10h18M8 3v4M16 3v4" /></svg> },
  drive: { label: "Dossier / Drive", svg: (p) => <svg {...base(p)}><path d="M3 6a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2Z" /></svg> },
  doc: { label: "Document", svg: (p) => <svg {...base(p)}><path d="M14 3H6a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8Z" /><path d="M14 3v5h5M8 13h8M8 17h6" /></svg> },
  chart: { label: "Graphique", svg: (p) => <svg {...base(p)}><path d="M4 20V4M4 20h16" /><path d="M8 16v-4M12 16V8M16 16v-6" /></svg> },
  truck: { label: "Livraison", svg: (p) => <svg {...base(p)}><path d="M2 6h11v10H2zM13 10h4l3 3v3h-7" /><circle cx="6" cy="17.5" r="1.8" /><circle cx="17" cy="17.5" r="1.8" /></svg> },
  phone: { label: "Téléphone", svg: (p) => <svg {...base(p)}><path d="M5 3h3l2 5-2.5 1.5a11 11 0 0 0 7 7L16 14l5 2v3a2 2 0 0 1-2 2A17 17 0 0 1 3 5a2 2 0 0 1 2-2Z" /></svg> },
  globe: { label: "Site web", svg: (p) => <svg {...base(p)}><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3a14 14 0 0 1 0 18M12 3a14 14 0 0 0 0 18" /></svg> },
  link: { label: "Lien", svg: (p) => <svg {...base(p)}><path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1" /><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1" /></svg> },
};

export function AppIcon({ icon, iconUrl, size = 22 }: { icon: string; iconUrl?: string | null; size?: number }) {
  if (iconUrl)
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={iconUrl} alt="" width={size} height={size} className="object-contain" style={{ width: size, height: size }} />;
  const I = (APP_ICONS[icon] ?? APP_ICONS.link).svg;
  return <I width={size} height={size} />;
}

export type AppLinkData = { id: string; label: string; url: string; icon: string; iconUrl: string | null };
