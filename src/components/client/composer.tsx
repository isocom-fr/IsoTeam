"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { postMessage } from "@/lib/actions";
import { formatBytes } from "@/lib/utils";
import { IconPaperclip, IconSend, IconX } from "@/components/icons";

export function Composer({
  channelId,
  parentId,
  placeholder = "Start a new conversation…",
  compact = false,
  autoFocus = false,
}: {
  channelId: string;
  parentId?: string;
  placeholder?: string;
  compact?: boolean;
  autoFocus?: boolean;
}) {
  const router = useRouter();
  const [body, setBody] = useState("");
  const [files, setFiles] = useState<File[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  const fileInput = useRef<HTMLInputElement>(null);

  const canSend = (body.trim().length > 0 || files.length > 0) && !pending;

  function send() {
    if (!canSend) return;
    setError(null);
    startTransition(async () => {
      try {
        if (files.length > 0) {
          const fd = new FormData();
          fd.set("channelId", channelId);
          fd.set("asMessage", "1");
          fd.set("body", body);
          if (parentId) fd.set("parentId", parentId);
          files.forEach((f) => fd.append("files", f));
          const res = await fetch("/api/upload", { method: "POST", body: fd });
          if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? "Upload failed.");
          router.refresh();
        } else {
          const fd = new FormData();
          fd.set("body", body);
          if (parentId) fd.set("parentId", parentId);
          const res = await postMessage(channelId, undefined, fd);
          if (res?.error) throw new Error(res.error);
        }
        setBody("");
        setFiles([]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't send.");
      }
    });
  }

  return (
    <div className={`rounded-xl border border-line bg-white ${compact ? "" : "shadow-sm"} focus-within:border-brand/60`}>
      <label className="sr-only" htmlFor={`composer-${parentId ?? channelId}`}>
        {placeholder}
      </label>
      <textarea
        id={`composer-${parentId ?? channelId}`}
        value={body}
        autoFocus={autoFocus}
        onChange={(e) => setBody(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
            e.preventDefault();
            send();
          }
        }}
        rows={compact ? 1 : 2}
        placeholder={placeholder}
        className="block w-full resize-none rounded-t-xl bg-transparent px-3 py-2.5 text-[15px] outline-none placeholder:text-muted/70"
      />
      {files.length > 0 && (
        <ul className="flex flex-wrap gap-2 px-3 pb-2">
          {files.map((f, i) => (
            <li key={i} className="flex items-center gap-2 rounded-md bg-paper px-2 py-1 text-xs">
              <span className="max-w-[12rem] truncate font-medium">{f.name}</span>
              <span className="text-muted">{formatBytes(f.size)}</span>
              <button type="button" aria-label={`Remove ${f.name}`} onClick={() => setFiles(files.filter((_, j) => j !== i))} className="text-muted hover:text-text">
                <IconX width={14} height={14} />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex items-center justify-between gap-2 border-t border-line/70 px-2 py-1.5">
        <div className="flex items-center gap-1">
          <input
            ref={fileInput}
            type="file"
            multiple
            className="hidden"
            onChange={(e) => {
              setFiles([...files, ...Array.from(e.target.files ?? [])].slice(0, 10));
              e.target.value = "";
            }}
          />
          <button type="button" onClick={() => fileInput.current?.click()} className="btn btn-ghost px-2 py-1.5 text-muted" aria-label="Attach files">
            <IconPaperclip width={18} height={18} />
          </button>
          {error ? <span className="text-xs text-red-700">{error}</span> : <span className="hidden text-xs text-muted sm:inline">Enter to send · Shift+Enter for a new line</span>}
        </div>
        <button type="button" onClick={send} disabled={!canSend} className="btn btn-primary px-3 py-1.5" aria-label="Send">
          <IconSend width={16} height={16} />
          <span className="hidden sm:inline">{pending ? "Sending…" : parentId ? "Reply" : "Post"}</span>
        </button>
      </div>
    </div>
  );
}

export function ReplyBox({ channelId, parentId }: { channelId: string; parentId: string }) {
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-2 px-4 py-2.5 text-sm font-medium text-brand hover:underline">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 14 4 9l5-5" /><path d="M4 9h10a6 6 0 0 1 6 6v5" /></svg>
        Reply
      </button>
    );
  return (
    <div className="px-3 py-2.5">
      <Composer channelId={channelId} parentId={parentId} placeholder="Write a reply…" compact autoFocus />
    </div>
  );
}
