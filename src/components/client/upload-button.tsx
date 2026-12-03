"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { IconUpload } from "@/components/icons";

export function UploadButton({ channelId, label = "Charger" }: { channelId: string; label?: string }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function upload(list: FileList | null) {
    if (!list || list.length === 0) return;
    const fd = new FormData();
    fd.set("channelId", channelId);
    Array.from(list).slice(0, 10).forEach((f) => fd.append("files", f));
    setError(null);
    start(async () => {
      const res = await fetch("/api/upload", { method: "POST", body: fd });
      if (!res.ok) setError((await res.json().catch(() => ({}))).error ?? "L’envoi a échoué.");
      else router.refresh();
    });
  }

  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs text-red-700">{error}</span>}
      <input ref={input} type="file" multiple className="hidden" onChange={(e) => { upload(e.target.files); e.target.value = ""; }} />
      <button type="button" className="btn btn-primary" onClick={() => input.current?.click()} disabled={pending}>
        <IconUpload width={16} height={16} />
        {pending ? "Envoi…" : label}
      </button>
    </div>
  );
}
