"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { MessageCircle, Phone } from "lucide-react";
import { callTarget } from "@/lib/telephony-rules";

const iconLink = "flex h-7 w-7 items-center justify-center rounded-md text-muted hover:bg-black/5 hover:text-navy";

/** Icônes « Envoyer un message » et « Appeler » (si la téléphonie est activée et la personne a un poste). */
export function PersonIcons({ name, chatHref, callHref, ext }: { name: string; chatHref: string; callHref: string | null; ext: string | null }) {
  return (
    <span className="flex shrink-0 items-center gap-0.5">
      <Link href={chatHref} className={iconLink} aria-label={`Envoyer un message à ${name}`} title={`Envoyer un message à ${name}`}>
        <MessageCircle size={16} aria-hidden />
      </Link>
      {callHref && (
        <a href={callHref} target={callTarget(callHref)} className={iconLink} aria-label={`Appeler ${name} (poste ${ext})`} title={`Appeler ${name} · poste ${ext}`}>
          <Phone size={16} aria-hidden />
        </a>
      )}
    </span>
  );
}

/** Nom cliquable : petite fenêtre avec les mêmes choix (message, appel). */
export function PersonName({ name, chatHref, callHref, ext }: { name: string; chatHref: string; callHref: string | null; ext: string | null }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!open) return;
    const down = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setOpen(false); };
    const key = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", down);
    document.addEventListener("keydown", key);
    return () => { document.removeEventListener("mousedown", down); document.removeEventListener("keydown", key); };
  }, [open]);
  return (
    <span ref={ref} className="relative block min-w-0">
      <button type="button" className="block max-w-full truncate text-left text-sm font-medium hover:text-navy hover:underline" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}>
        {name}
      </button>
      {open && (
        <span role="menu" className="absolute left-0 top-full z-30 mt-1 block w-60 rounded-lg border border-line bg-white py-1 text-sm text-text shadow-xl">
          <Link role="menuitem" href={chatHref} className="flex items-center gap-3 px-3 py-2 hover:bg-paper" onClick={() => setOpen(false)}>
            <MessageCircle size={17} className="text-navy" aria-hidden /> Envoyer un message
          </Link>
          {callHref ? (
            <a role="menuitem" href={callHref} target={callTarget(callHref)} className="flex items-center gap-3 px-3 py-2 hover:bg-paper" onClick={() => setOpen(false)}>
              <Phone size={17} className="text-navy" aria-hidden /> Appeler <span className="ml-auto text-xs text-muted">poste {ext}</span>
            </a>
          ) : null}
        </span>
      )}
    </span>
  );
}
