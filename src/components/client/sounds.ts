/**
 * Sons des notifications (lot C4), synthétisés dans le navigateur (Web Audio) : aucun fichier ni service tiers,
 * donc libres de droits. « aucun » = silence.
 */
export const SOUNDS = [
  { id: "carillon", label: "Carillon" },
  { id: "goutte", label: "Goutte" },
  { id: "ping", label: "Ping" },
  { id: "douceur", label: "Douceur" },
  { id: "tambour", label: "Tambour" },
  { id: "aucun", label: "Aucun" },
] as const;

type Note = { f: number; at: number; dur: number; type?: OscillatorType; vol?: number; to?: number };
const PATTERNS: Record<string, Note[]> = {
  carillon: [{ f: 880, at: 0, dur: 0.35 }, { f: 1318.5, at: 0.12, dur: 0.35 }],
  goutte: [{ f: 1400, at: 0, dur: 0.18, to: 600, vol: 0.2 }],
  ping: [{ f: 1760, at: 0, dur: 0.25, type: "triangle", vol: 0.14 }],
  douceur: [{ f: 523.25, at: 0, dur: 0.5, vol: 0.12 }, { f: 659.25, at: 0.15, dur: 0.5, vol: 0.12 }, { f: 783.99, at: 0.3, dur: 0.6, vol: 0.12 }],
  // Lot G : l'ancien tambour (180 Hz) tombait sous ce que restituent les haut-parleurs d'un portable ; deux coups
  // plus aigus et plus forts, avec une harmonique pour qu'on l'entende partout.
  tambour: [
    { f: 340, at: 0, dur: 0.16, type: "triangle", vol: 0.45, to: 130 },
    { f: 680, at: 0, dur: 0.06, type: "sine", vol: 0.12, to: 260 },
    { f: 420, at: 0.17, dur: 0.18, type: "triangle", vol: 0.45, to: 150 },
    { f: 840, at: 0.17, dur: 0.06, type: "sine", vol: 0.12, to: 300 },
  ],
};

export function playSound(id: string) {
  const notes = PATTERNS[id];
  if (!notes) return;
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const t = ctx.currentTime;
    for (const n of notes) {
      const o = ctx.createOscillator();
      const g = ctx.createGain();
      o.type = n.type ?? "sine";
      o.frequency.setValueAtTime(n.f, t + n.at);
      if (n.to) o.frequency.exponentialRampToValueAtTime(n.to, t + n.at + n.dur);
      g.gain.setValueAtTime(0.0001, t + n.at);
      g.gain.exponentialRampToValueAtTime(n.vol ?? 0.18, t + n.at + 0.02);
      g.gain.exponentialRampToValueAtTime(0.0001, t + n.at + n.dur);
      o.connect(g).connect(ctx.destination);
      o.start(t + n.at);
      o.stop(t + n.at + n.dur + 0.05);
    }
    setTimeout(() => void ctx.close(), 1500);
  } catch {
    /* son indisponible (navigateur sans interaction, mode économie) */
  }
}
