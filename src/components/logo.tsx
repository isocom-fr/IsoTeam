/** Marque IsoTeams : le pictogramme "i + bulle" de la charte Isocom (marine + corail). */
export function LogoMark({ size = 32, className = "", onDark = false }: { size?: number; className?: string; onDark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      {!onDark && <rect width="32" height="32" rx="8" fill="#1e3151" />}
      <circle cx="8" cy="6.6" r="2.6" fill="#fff" />
      <path d="M22.4 12.6A8.6 8.6 0 1 0 22.4 24.8M8 11.2v8" fill="none" stroke="#eb6a65" strokeWidth="3.4" strokeLinecap="round" />
      <path d="M10.2 24.4 8.6 29.6l5.4-3.2z" fill="#eb6a65" />
      <circle cx="13.2" cy="18.7" r="1.35" fill="#fff" />
      <circle cx="16.8" cy="18.7" r="1.35" fill="#fff" />
      <circle cx="20.4" cy="18.7" r="1.35" fill="#fff" />
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={32} />
      <span className={`font-display text-xl font-bold tracking-tight ${light ? "text-white" : "text-navy"}`}>
        Iso<span className="text-coral">Teams</span>
      </span>
    </span>
  );
}
