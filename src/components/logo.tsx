/**
 * Sigle officiel Isocom (fichier « LOGO ISOCOM - SIGLE », Illustrator) : « i » corail et bulle de dialogue.
 * Couleurs de la charte : corail #F2535F, bleu marine #1E304F. Sur fond foncé, le point du « i » et les
 * trois points passent en blanc (version inversée fournie dans le même fichier).
 */
const CORAL = "#f2535f";
const NAVY = "#1e304f";
const CORAL_PATHS = ["M 275.0 272.5 C 293.6 299.0 297.9 327.9 298.6 345.6 C 298.8 351.4 305.6 354.1 309.7 350.2 C 351.8 310.0 400.1 310.5 406.6 310.5 C 416.4 310.5 486.0 311.1 526.9 379.9 C 530.8 386.3 537.7 390.3 545.2 390.3 L 609.1 390.3 C 623.2 390.3 633.7 376.6 629.5 363.1 C 602.2 275.8 518.2 210.7 407.1 210.7 C 360.4 210.1 317.8 221.5 281.7 241.9 C 270.8 248.0 267.8 262.3 275.0 272.5", "M 613.2 510.7 L 544.7 510.7 C 537.2 510.7 530.3 514.7 526.4 521.2 C 502.1 561.9 457.6 589.3 406.6 589.3 C 399.4 589.3 392.3 588.7 385.4 587.6 C 379.9 586.8 374.4 588.3 370.0 591.5 L 336.7 615.8 C 332.5 618.8 326.6 616.2 326.1 611.0 L 321.5 568.3 C 321.0 563.0 318.6 558.0 314.6 554.5 C 285.6 529.0 267.3 491.6 267.3 449.9 C 267.3 435.5 267.6 353.1 267.6 353.1 C 267.6 303.1 237.2 261.0 192.2 248.9 C 178.6 245.3 165.3 255.5 165.3 269.5 L 165.5 456.1 C 165.5 467.4 166.0 478.8 167.6 490.0 C 184.3 604.5 280.8 690.1 407.1 688.3 C 467.6 688.3 519 671.9 561.7 638.3 C 596.6 610.9 620.6 577.8 633.6 538.2 C 638.0 524.6 627.5 510.7 613.2 510.7"];
const DOT_PATHS = ["M 219.4 220.9 C 249.5 221.0 273.3 197.3 273.4 167.2 C 273.6 136.8 250.7 112.5 220.9 111.6 C 190.5 110.6 164.9 136.2 165.4 167.0 C 165.9 197.3 189.5 220.8 219.4 220.9", "M 385.6 449.3 C 385.6 460.5 394.7 469.6 405.9 469.6 C 417.1 469.6 426.2 460.5 426.2 449.3 C 426.2 438.1 417.1 428.9 405.9 428.9 C 394.7 428.9 385.6 438.1 385.6 449.3", "M 451.4 449.3 C 451.4 460.5 460.5 469.6 471.7 469.6 C 482.9 469.6 492.1 460.5 492.1 449.3 C 492.1 438.1 482.9 428.9 471.7 428.9 C 460.5 428.9 451.4 438.1 451.4 449.3", "M 319.7 449.3 C 319.7 460.5 328.9 469.6 340.1 469.6 C 351.3 469.6 360.4 460.5 360.4 449.3 C 360.4 438.1 351.3 428.9 340.1 428.9 C 328.9 428.9 319.7 438.1 319.7 449.3"];

export function LogoMark({ size = 32, className = "", onDark = false }: { size?: number; className?: string; onDark?: boolean }) {
  return (
    <svg width={size} height={size} viewBox="99.5 100 600 600" className={className} aria-hidden="true">
      {CORAL_PATHS.map((d) => <path key={d.slice(0, 12)} d={d} fill={CORAL} />)}
      {DOT_PATHS.map((d) =>
        onDark ? (
          <path key={d.slice(0, 12)} d={d} fill="#fff" />
        ) : (
          // En thème sombre, version inversée (points blancs) pour rester lisible.
          <path key={d.slice(0, 12)} d={d} fill={NAVY} className="dark:fill-white" />
        ),
      )}
    </svg>
  );
}

export function Logo({ light = false }: { light?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2">
      <LogoMark size={34} onDark={light} />
      <span className={`font-display text-xl font-bold tracking-tight ${light ? "text-white" : "text-navy"}`}>
        Iso<span className="text-coral">Teams</span>
      </span>
    </span>
  );
}
