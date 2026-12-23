"use client";

import { useRef, useState } from "react";
import { errorText } from "@/lib/user-error";

const SIZE = 256; // côté de l'image enregistrée, en pixels (suffisant pour les plus grands avatars affichés)

/** Recadre l'image au centre en carré et la réduit, dans le navigateur, avant l'envoi. */
async function squareJpeg(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.fillStyle = "#ffffff"; // fond blanc pour les PNG transparents
  ctx.fillRect(0, 0, SIZE, SIZE);
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, SIZE, SIZE);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("toBlob"))), "image/jpeg", 0.88));
}

/**
 * Choisir, remplacer ou retirer la photo d'une personne (kind « u ») ou l'image d'une équipe (kind « t »).
 * `preview` affiche l'avatar actuel ; la page est rechargée après l'enregistrement pour afficher la nouvelle image partout.
 */
export function PhotoUpload({ kind, id, preview, label }: { kind: "u" | "t" | "c"; id: string; preview: React.ReactNode; label: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async (method: "POST" | "DELETE", body?: FormData) => {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/photo/${kind}/${id}`, { method, body });
      if (!res.ok) {
        const j = (await res.json().catch(() => null)) as { error?: string } | null;
        throw new Error(j?.error ?? "L’envoi n’a pas abouti. Réessayez.");
      }
      window.location.reload();
    } catch (e) {
      setError(errorText(e, "L’envoi n’a pas abouti. Réessayez."));
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center gap-4">
      {preview}
      <div className="space-y-1.5">
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-outline" disabled={busy} onClick={() => input.current?.click()}>
            {busy ? "Enregistrement…" : label}
          </button>
          <button type="button" className="btn btn-ghost text-muted" disabled={busy} onClick={() => send("DELETE")}>
            Retirer
          </button>
        </div>
        <p className="text-xs text-muted">JPEG, PNG ou WebP. L’image est recadrée en carré.</p>
        {error && <p className="text-xs text-red-700" role="alert">{error}</p>}
      </div>
      <input
        ref={input}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={async (e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (!file) return;
          try {
            const blob = await squareJpeg(file);
            const fd = new FormData();
            fd.append("file", blob, "photo.jpg");
            await send("POST", fd);
          } catch {
            setError("Cette image ne peut pas être lue. Essayez une autre image (JPEG ou PNG).");
          }
        }}
      />
    </div>
  );
}
