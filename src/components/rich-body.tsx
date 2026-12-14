import "server-only";
import { sanitizeRich } from "@/lib/rich";
import { MessageBody } from "@/components/ui";
import { Emoji } from "@/components/emoji";
import { EMOJI_RE, emojiImage, emojifyHtml } from "@/lib/emoji";

/** Texte brut : émojis remplacés par leur image Fluent (style Teams). */
function emojiNodes(text: string): React.ReactNode {
  if (!text) return text;
  const parts = text.split(EMOJI_RE);
  if (parts.length === 1) return text;
  return parts.map((p, i) => (i % 2 === 1 && emojiImage(p) ? <Emoji key={i} e={p} size={20} /> : p));
}

/**
 * Corps d'un message : HTML riche (nettoyé à l'enregistrement, et de nouveau ici par sécurité),
 * sinon texte brut avec liens, mentions et GIF.
 */
export function RichBody({ body, html, names }: { body: string; html: string | null; names: string[] }) {
  if (!html) return <MessageBody text={body} names={names} renderText={emojiNodes} />;
  // Le HTML ne contient que les balises de la liste blanche de sanitizeRich (pas de script, pas d'attribut d'événement).
  return <div className="rich break-words text-[14px] leading-relaxed" dangerouslySetInnerHTML={{ __html: emojifyHtml(sanitizeRich(html)) }} />;
}
