"use client";

import { useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Bot } from "lucide-react";
import { discardProposal, sendProposal } from "@/lib/mcp-proposal-actions";
import { errorText } from "@/lib/user-error";
import { splitPost } from "@/lib/mcp/split-post";

export type ProposalItem = { id: string; tokenName: string; kind: string; content: string; /** Nouvelle publication de canal : la première ligne sera l'objet */ post?: boolean; context: string | null; href?: string | null };

function Card({ p }: { p: ProposalItem }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [editing, setEditing] = useState(false);
  const [text, setText] = useState(p.content);
  const [error, setError] = useState<string | null>(null);
  const run = (fn: () => Promise<void>) =>
    start(async () => {
      setError(null);
      try {
        await fn();
        router.refresh();
      } catch (e) {
        setError(errorText(e, "Une erreur est survenue."));
      }
    });
  return (
    <div className="rounded-lg border border-navy/20 bg-brand-soft/60 p-3 text-sm" role="group" aria-label={`Proposition de ${p.tokenName}`}>
      <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-navy">
        <Bot size={14} aria-hidden /> Proposition de {p.tokenName}
        {p.context && (p.href ? <Link href={p.href} className="font-normal text-muted hover:underline">· {p.context}</Link> : <span className="font-normal text-muted">· {p.context}</span>)}
      </p>
      {p.kind === "reaction" ? (
        <p>Réagir <span className="text-lg">{p.content}</span></p>
      ) : p.kind === "card_members" ? (
        <p>Affecter : {p.content}</p>
      ) : editing ? (
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={Math.min(12, Math.max(3, text.split("\n").length + 1))} className="input w-full text-sm" maxLength={p.kind === "comment" ? 10000 : 4000} aria-label="Texte de la proposition" autoFocus />
      ) : p.post ? (
        <>
          <p className="font-semibold"><span className="font-normal text-muted">Objet : </span>{splitPost(p.content).subject}</p>
          {splitPost(p.content).text && <p className="mt-1 whitespace-pre-wrap">{splitPost(p.content).text}</p>}
        </>
      ) : (
        <p className="whitespace-pre-wrap">{p.content}</p>
      )}
      {error && <p role="alert" className="mt-2 rounded bg-red-50 px-2 py-1 text-red-700">{error}</p>}
      <div className="mt-2 flex flex-wrap justify-end gap-2">
        <button type="button" disabled={pending} className="btn btn-outline h-8 px-3 text-xs" onClick={() => run(() => discardProposal(p.id))}>
          Jeter
        </button>
        {(p.kind === "message" || p.kind === "comment") &&
          (editing ? (
            <button type="button" disabled={pending} className="btn btn-outline h-8 px-3 text-xs" onClick={() => { setEditing(false); setText(p.content); }}>
              Annuler
            </button>
          ) : (
            <button type="button" disabled={pending} className="btn btn-outline h-8 px-3 text-xs" onClick={() => setEditing(true)}>
              Modifier
            </button>
          ))}
        <button type="button" disabled={pending || (editing && !text.trim())} className="btn btn-primary h-8 px-3 text-xs" onClick={() => run(() => sendProposal(p.id, editing ? text : undefined))}>
          {pending ? "Envoi…" : p.kind === "card_members" || p.kind === "comment" ? "Valider" : "Envoyer"}
        </button>
      </div>
    </div>
  );
}

export function ProposalCards({ items }: { items: ProposalItem[] }) {
  if (!items.length) return null;
  return <div className="mx-auto mb-2 w-full max-w-[920px] space-y-2">{items.map((p) => <Card key={p.id} p={p} />)}</div>;
}
