import "server-only";
import { sanitizeRich } from "@/lib/rich";
import { MessageBody } from "@/components/ui";

/**
 * Corps d'un message : HTML riche (nettoyé à l'enregistrement, et de nouveau ici par sécurité),
 * sinon texte brut avec liens, mentions et GIF.
 */
export function RichBody({ body, html, names }: { body: string; html: string | null; names: string[] }) {
  if (!html) return <MessageBody text={body} names={names} />;
  // Le HTML ne contient que les balises de la liste blanche de sanitizeRich (pas de script, pas d'attribut d'événement).
  return <div className="rich break-words text-[14px] leading-relaxed" dangerouslySetInnerHTML={{ __html: sanitizeRich(html) }} />;
}
