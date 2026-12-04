"use client";

import { useEffect, useRef, useTransition } from "react";
import { markAllActivityRead, setActivityRead } from "@/lib/actions";
import { MoreMenu } from "@/components/client/message-actions";

export function ActivityTools({ hasUnread }: { hasUnread: boolean }) {
  const [pending, start] = useTransition();
  if (!hasUnread) return null;
  return (
    <button type="button" disabled={pending} onClick={() => start(() => markAllActivityRead())} className="text-xs text-navy hover:underline disabled:opacity-50">
      Tout marquer comme lu
    </button>
  );
}

/** Passe en lu les notifications du fil ouvert, une fois à l'ouverture (« marquer comme non lu » reste possible ensuite). */
export function MarkActivityRead({ threadId, keys }: { threadId: string; keys: string[] }) {
  const latest = useRef(keys);
  useEffect(() => {
    latest.current = keys;
  });
  useEffect(() => {
    if (latest.current.length) setActivityRead(latest.current, true).catch(() => {});
  }, [threadId]);
  return null;
}

export function ActivityItemMenu({ activityKey, read }: { activityKey: string; read: boolean }) {
  const [, start] = useTransition();
  return (
    <MoreMenu
      label="Options de la notification"
      items={[{ label: read ? "Marquer comme non lu" : "Marquer comme lu", onSelect: () => start(() => setActivityRead([activityKey], !read)) }]}
    />
  );
}
