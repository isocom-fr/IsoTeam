import Link from "next/link";
import { db } from "@/lib/db";
import { channelVisibleWhere } from "@/lib/channel-access-rules";
import { conversationTitle } from "@/lib/chat";

type F = { de: string; dans: string; date: string; du: string; au: string; pj: boolean; mention: boolean };

/**
 * Filtres de la page Recherche (lot C4) : De, Dans (équipe, canal ou conversation), Date, Avec pièce jointe, M'a mentionné.
 * Formulaire GET : les filtres sont dans l'adresse (lien partageable) ; les droits de lecture ne changent pas.
 */
export async function SearchFilters({ userId, q, f }: { userId: string; q: string; f: F }) {
  const [people, teams, convs] = await Promise.all([
    db.user.findMany({ where: { active: true }, select: { id: true, name: true }, orderBy: { name: "asc" } }),
    db.team.findMany({
      where: { memberships: { some: { userId } } },
      select: { id: true, name: true, channels: { where: channelVisibleWhere(userId), select: { id: true, name: true, isDefault: true }, orderBy: [{ isDefault: "desc" }, { name: "asc" }] } },
      orderBy: { name: "asc" },
    }),
    db.conversation.findMany({
      where: { members: { some: { userId } } },
      include: { members: { include: { user: { select: { id: true, name: true, avatarColor: true } } } } },
      orderBy: { lastMessageAt: "desc" },
      take: 30,
    }),
  ]);
  const active = !!(f.de || f.dans || f.date || f.pj || f.mention);
  const sel = "input h-8 w-auto max-w-[14rem] py-0 text-xs";
  return (
    <form action="/recherche" className="mb-6 flex flex-wrap items-center gap-2 text-xs" aria-label="Filtres de recherche">
      <input type="hidden" name="q" value={q} />
      <label className="flex items-center gap-1">
        <span className="text-muted">De</span>
        <select name="de" defaultValue={f.de} className={sel}>
          <option value="">Tout le monde</option>
          {people.map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
        </select>
      </label>
      <label className="flex items-center gap-1">
        <span className="text-muted">Dans</span>
        <select name="dans" defaultValue={f.dans} className={sel}>
          <option value="">Partout</option>
          {teams.map((t) => (
            <optgroup key={t.id} label={t.name}>
              <option value={`t:${t.id}`}>Toute l’équipe {t.name}</option>
              {t.channels.map((c) => (
                <option key={c.id} value={`c:${c.id}`}>{c.isDefault ? "Général" : c.name}</option>
              ))}
            </optgroup>
          ))}
          {convs.length > 0 && (
            <optgroup label="Conversations">
              {convs.map((c) => (
                <option key={c.id} value={`v:${c.id}`}>{conversationTitle(c, userId)}</option>
              ))}
            </optgroup>
          )}
        </select>
      </label>
      <label className="flex items-center gap-1">
        <span className="text-muted">Date</span>
        <select name="date" defaultValue={f.date} className={sel}>
          <option value="">N’importe quand</option>
          <option value="jour">Aujourd’hui</option>
          <option value="7">7 derniers jours</option>
          <option value="30">30 derniers jours</option>
          <option value="plage">Entre deux dates…</option>
        </select>
      </label>
      <label className="flex items-center gap-1">
        <span className="text-muted">du</span>
        <input type="date" name="du" defaultValue={f.du} className={sel} aria-label="Du (avec « Entre deux dates »)" />
      </label>
      <label className="flex items-center gap-1">
        <span className="text-muted">au</span>
        <input type="date" name="au" defaultValue={f.au} className={sel} aria-label="Au (avec « Entre deux dates »)" />
      </label>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" name="pj" value="1" defaultChecked={f.pj} /> Avec pièce jointe
      </label>
      <label className="flex items-center gap-1.5">
        <input type="checkbox" name="mention" value="1" defaultChecked={f.mention} /> M’a mentionné
      </label>
      <button className="btn btn-ghost h-8 px-3 text-xs">Filtrer</button>
      {active && (
        <Link href={`/recherche?${new URLSearchParams({ q })}`} className="text-navy hover:underline">
          Effacer les filtres
        </Link>
      )}
    </form>
  );
}
