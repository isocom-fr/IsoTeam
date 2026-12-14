import { emojiFile } from "@/lib/emoji";

/**
 * Émoji affiché avec l'image Fluent (style Teams). Repli sur le caractère si l'émoji n'a pas d'image.
 * L'image garde le caractère en texte alternatif : copier-coller et lecteurs d'écran restent corrects.
 */
export function Emoji({ e, size = 20, className = "" }: { e: string; size?: number; className?: string }) {
  const f = emojiFile(e);
  if (!f) return <span className={className} style={{ fontSize: size * 0.9, lineHeight: 1 }}>{e}</span>;
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={`/emoji/${f}.webp`} alt={e} width={size} height={size} loading="lazy" decoding="async" draggable={false} className={`inline-block shrink-0 select-none align-[-0.2em] ${className}`} />;
}
