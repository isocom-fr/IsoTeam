import { EMOJI_CATEGORIES } from "@/lib/emoji-data";

/** Codes anglais usuels (Teams, Slack, GitHub) : « :thumbsup: », « :tada: »… */
const CODES: Record<string, string> = {
  thumbsup: "👍", "+1": "👍", thumbsdown: "👎", "-1": "👎", ok: "👌", ok_hand: "👌", clap: "👏", pray: "🙏", wave: "👋",
  muscle: "💪", raised_hands: "🙌", handshake: "🤝", point_right: "👉", point_left: "👈", eyes: "👀",
  smile: "😄", smiley: "😃", grin: "😁", laughing: "😆", joy: "😂", rofl: "🤣", wink: "😉", blush: "😊", innocent: "😇",
  heart_eyes: "😍", kiss: "😘", yum: "😋", sunglasses: "😎", nerd: "🤓", thinking: "🤔", neutral: "😐", unamused: "😒",
  rolling_eyes: "🙄", grimacing: "😬", relieved: "😌", pensive: "😔", sleepy: "😪", sleeping: "😴", mask: "😷",
  confused: "😕", worried: "😟", open_mouth: "😮", astonished: "😲", flushed: "😳", pleading: "🥺", cry: "😢", sob: "😭",
  scream: "😱", angry: "😠", rage: "😡", party: "🥳", partying_face: "🥳", skull: "💀", poop: "💩", clown: "🤡",
  heart: "❤️", broken_heart: "💔", fire: "🔥", tada: "🎉", sparkles: "✨", star: "⭐", "100": "💯", check: "✅",
  white_check_mark: "✅", heavy_check_mark: "✔️", x: "❌", warning: "⚠️", question: "❓", exclamation: "❗",
  rocket: "🚀", bulb: "💡", coffee: "☕", beer: "🍺", pizza: "🍕", cake: "🎂", gift: "🎁", trophy: "🏆", money: "💰",
  calendar: "📅", phone: "📞", email: "📧", memo: "📝", pushpin: "📌", lock: "🔒", key: "🔑", bell: "🔔", zzz: "💤",
  sun: "☀️", rain: "🌧️", snowflake: "❄️", metal: "🤘", sweat_smile: "😅", upside_down: "🙃", hugs: "🤗", shrug: "🤷",
};

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

/** Libellé court d'un émoji du catalogue : les premiers mots de ses mots-clés français. */
const LABELS = new Map<string, string>();
for (const c of EMOJI_CATEGORIES) for (const [e, k] of c.items) if (!LABELS.has(e)) LABELS.set(e, k.split(" ").slice(0, 4).join(" "));

/**
 * Suggestions pour « :xx » : codes anglais qui commencent par la saisie, puis émojis dont un mot-clé français
 * commence par la saisie (sans accents). Une saisie terminée par « : » (code complet) ne garde que le code exact.
 */
export function emojiSuggestions(query: string, limit = 7) {
  const q = norm(query.replace(/:$/, ""));
  if (q.length < 2) return [];
  const out: { emoji: string; label: string }[] = [];
  const seen = new Set<string>();
  const push = (emoji: string, label: string) => {
    if (seen.has(emoji) || out.length >= limit) return;
    seen.add(emoji);
    out.push({ emoji, label });
  };
  if (query.endsWith(":")) {
    if (CODES[q]) push(CODES[q], `:${q}:`);
    return out;
  }
  for (const [code, e] of Object.entries(CODES)) if (code.startsWith(q)) push(e, `:${code}:`);
  // D'abord les émojis dont le nom commence par la saisie (« :pou » → pouce vers le haut), puis les autres mots-clés.
  const ranked: [number, string, string][] = [];
  for (const c of EMOJI_CATEGORIES) {
    for (const [e, k] of c.items) {
      const words = norm(k).split(" ");
      const label = LABELS.get(e) ?? k;
      if (norm(label).startsWith(q)) ranked.push([0, e, label]);
      else if (words.some((w) => w.startsWith(q))) ranked.push([1, e, label]);
    }
  }
  ranked.sort((a, b) => a[0] - b[0]);
  for (const [, e, label] of ranked) push(e, label);
  return out;
}
