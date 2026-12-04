"use client";

import { useTransition } from "react";
import { toggleSaved } from "@/lib/actions";

export function UnsaveButton({ kind, id }: { kind: "message" | "chat"; id: string }) {
  const [pending, start] = useTransition();
  return (
    <button type="button" disabled={pending} onClick={() => start(() => toggleSaved(kind, id))} className="self-start rounded px-2 py-1 text-xs text-muted hover:bg-black/5 hover:text-text" title="Retirer des éléments enregistrés">
      Retirer
    </button>
  );
}
