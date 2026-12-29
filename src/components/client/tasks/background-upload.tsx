"use client";

import { useRef, useState } from "react";
import { useTransition } from "@/components/client/use-safe-transition";
import { useRouter } from "next/navigation";
import { ImagePlus } from "lucide-react";

/** « Image » du fond d'un projet (lot G, comme Planka) : envoi d'une photo qui remplace le dégradé. */
export function BackgroundUpload({ projectId }: { projectId: string }) {
  const input = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const send = (file: File) =>
    start(async () => {
      setError(null);
      const fd = new FormData();
      fd.set("file", file);
      const r = await fetch(`/api/taches/fond/${projectId}`, { method: "POST", body: fd });
      const j = (await r.json().catch(() => ({}))) as { error?: string };
      if (!r.ok) return setError(j.error ?? "L’image n’a pas pu être envoyée.");
      router.refresh();
    });
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2">
      <button type="button" className="btn btn-outline" disabled={pending} onClick={() => input.current?.click()}>
        <ImagePlus size={16} aria-hidden /> {pending ? "Envoi…" : "Choisir une image"}
      </button>
      <span className="text-xs text-muted">JPEG, PNG, WebP ou GIF, 8 Mo au plus.</span>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp,image/gif"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) send(f);
        }}
      />
      {error && <p role="alert" className="w-full text-xs text-red-700">{error}</p>}
    </div>
  );
}
