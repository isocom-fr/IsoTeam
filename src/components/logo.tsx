export function LogoMark({ size = 32, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" className={className} aria-hidden="true">
      <rect width="32" height="32" rx="9" fill="#0e5e5a" />
      <path d="M7 16.5 16 9l9 7.5" fill="none" stroke="#fff" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="12" cy="21" r="2.6" fill="#fff" />
      <circle cx="20" cy="21" r="2.6" fill="#e0703a" />
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={30} />
      <span className={`font-display text-xl font-bold ${light ? "text-white" : "text-ink"}`}>IsoTeams</span>
    </span>
  );
}
