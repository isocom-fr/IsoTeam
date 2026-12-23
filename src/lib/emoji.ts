import { EMOJI_FILES } from "@/lib/emoji-files";

/*
 * Affichage des émojis (images Fluent), réactions rapides, teintes de peau : sans le catalogue complet
 * (mots-clés de recherche, 144 Ko), chargé seulement par le sélecteur et l'éditeur (lib/emoji-search.ts).
 */

/** Réactions rapides au survol d'un message, comme dans Teams. */
export const QUICK_REACTIONS = ["👍", "❤️", "😆", "😮"] as const;

const FILE = new Map<string, string>();
const strip = (e: string) => e.replace(/\uFE0F/g, "");
for (const f of EMOJI_FILES.split(" ")) {
  const e = f.split("-").map((h) => String.fromCodePoint(parseInt(h, 16))).join("");
  FILE.set(e, f);
  if (!FILE.has(strip(e))) FILE.set(strip(e), f);
}

/** Nom de l'image Fluent d'un émoji (public/emoji/<nom>.webp), ou null s'il n'en a pas. */
export function emojiFile(e: string) {
  return FILE.get(e) ?? FILE.get(strip(e)) ?? null;
}

/** Teintes de peau proposées (modificateurs Unicode), dans l'ordre de Teams. */
export const SKIN_TONES = [
  { id: "", label: "Par défaut", mod: "" },
  { id: "1", label: "Claire", mod: "\u{1F3FB}" },
  { id: "2", label: "Moyennement claire", mod: "\u{1F3FC}" },
  { id: "3", label: "Intermédiaire", mod: "\u{1F3FD}" },
  { id: "4", label: "Moyennement foncée", mod: "\u{1F3FE}" },
  { id: "5", label: "Foncée", mod: "\u{1F3FF}" },
] as const;
const TONE_RE = /[\u{1F3FB}-\u{1F3FF}]/gu;
/** Émojis de mains et de personnes qui acceptent une teinte de peau (un seul caractère de base, tirés du catalogue). */
const TONABLE = new Set([..."👋🤚🖐✋🖖🫱🫲🫳🫴🫷🫸👌🤌🤏✌🤞🫰🤟🤘🤙👈👉👆🖕👇☝🫵👍👎✊👊🤛🤜👏🙌🫶👐🤲🤝🙏✍💅🤳💪🦵🦶👂🦻👃👶🧒👦👧🧑👱👨🧔👩🧓👴👵🙍🙎🙅🙆💁🙋🧏🙇🤦🤷👮🕵💂🥷👷🫅🤴👸👳👲🧕🤵👰🤰🫃🫄🤱👼🎅🤶🦸🦹🧙🧚🧛🧜🧝🧞🧟🧌💆💇🚶🧍🧎🏃💃🕺🕴👯🧖🧗🤺🏇⛷🏂🏌🏄🚣🏊⛹🏋🚴🚵🤸🤼🤽🤾🤹🧘🛀🛌👭👫👬💏💑🗣👤👥🫂👪👣"]);
/** Applique la teinte de peau choisie aux émojis qui en ont (les autres sont rendus tels quels). */
export function withSkinTone(e: string, tone: string | null | undefined) {
  const mod = SKIN_TONES.find((t) => t.id === (tone ?? ""))?.mod ?? "";
  const base = strip(e.replace(TONE_RE, ""));
  return mod && TONABLE.has(base) ? base + mod : e;
}

/** Émoji du catalogue, avec ou sans teinte de peau (utilisé pour valider les réactions côté serveur). */
export const isKnownEmoji = (e: string) => emojiFile(e) !== null || emojiFile(e.replace(TONE_RE, "")) !== null;

/** Séquences d'émojis dans un texte (avec variantes, couleurs de peau, combinaisons ZWJ, drapeaux, touches). */
export const EMOJI_RE = /(\p{Extended_Pictographic}(?:\uFE0F|\u200D\p{Extended_Pictographic}\uFE0F?|[\u{1F3FB}-\u{1F3FF}])*|[\u{1F1E6}-\u{1F1FF}]{2}|[#*0-9]\uFE0F?\u20E3)/gu;

/** Symboles laissés en texte : ©, ®, ™ (Teams dessine en couleur les autres, flèches ➡ comprises). */
const TEXT_SYMBOLS = new Set([..."©®™"]);

/**
 * Émoji « graphique » affiché en image Fluent (en couleur). Comme dans Teams (lot G), les symboles émoji
 * à présentation texte par défaut (⚠, ☎, ✔, ❤…) sont aussi en couleur ; seuls ©, ® et ™ restent en texte.
 */
export function emojiImage(e: string) {
  const first = String.fromCodePoint(e.codePointAt(0) ?? 0);
  if (TEXT_SYMBOLS.has(first) && !e.includes("\uFE0F")) return null;
  return emojiFile(e);
}

/**
 * Texte brut (noms de canaux, d'équipes…) : ajoute le sélecteur de variante émoji (U+FE0F) aux symboles
 * à présentation texte par défaut, pour que le navigateur les dessine en couleur comme Teams (lot G).
 */
export function colorEmoji(text: string) {
  return text.replace(/(\p{Extended_Pictographic})(?![\uFE0E\uFE0F\u200D\u{1F3FB}-\u{1F3FF}])/gu, (c) =>
    TEXT_SYMBOLS.has(c) || /\p{Emoji_Presentation}/u.test(c) ? c : `${c}\uFE0F`,
  );
}

/** Remplace, dans du HTML déjà nettoyé, les émojis du texte par leur image Fluent (les balises ne sont pas touchées). */
export function emojifyHtml(html: string) {
  return html
    .split(/(<[^>]+>)/)
    .map((part) =>
      part.startsWith("<")
        ? part
        : part.replace(EMOJI_RE, (e) => {
            const f = emojiImage(e);
            return f ? `<img class="emoji-inline" src="/emoji/${f}.webp" alt="${e}" draggable="false">` : e;
          }),
    )
    .join("");
}
