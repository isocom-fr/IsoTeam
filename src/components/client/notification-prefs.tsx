"use client";

import { useState } from "react";
import { saveNotificationPrefs } from "@/lib/admin-actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";

export type KindInfo = { field: string; label: string; help: string; locked: boolean; defaultOn: boolean };
type Kinds = Record<string, boolean>;
export type NotificationPrefsData = {
  kinds: Kinds;
  emailSkipWhenActive: boolean;
  quietEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  quietWeekend: boolean;
};

const PRESETS = [
  { id: "all", label: "Toutes les activités", help: "Mentions, réponses, messages privés, équipes, tâches", pick: () => true },
  { id: "direct", label: "Messages privés et mentions", help: "Ce qui vous est adressé directement", pick: (f: string) => f === "emailOnMention" || f === "emailOnChat" || f === "emailOnTask" },
  { id: "none", label: "Aucune notification", help: "Tout ce qui est réglable est désactivé (les messages privés gardent leur notification sur l’appareil)", pick: () => false },
] as const;

function Toggle({ name, checked, onChange, label, help }: { name: string; checked: boolean; onChange: (v: boolean) => void; label: string; help?: string }) {
  return (
    <label className="flex cursor-pointer items-start gap-3 rounded-md p-1.5 hover:bg-navy-50/60">
      <input type="checkbox" name={name} checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-1 size-4 accent-coral" />
      <span>
        <span className="block text-sm font-medium">{label}</span>
        {help && <span className="block text-xs text-muted">{help}</span>}
      </span>
    </label>
  );
}

export function NotificationPrefs({ initial, kinds, email, mailOff }: { initial: NotificationPrefsData; kinds: KindInfo[]; email: string; mailOff: boolean }) {
  const free = kinds.filter((k) => !k.locked);
  const apply = (pick: (f: string) => boolean, base: Kinds) => Object.fromEntries(kinds.map((k) => [k.field, k.locked ? base[k.field] : pick(k.field)]));
  const same = (a: Kinds, b: Kinds) => free.every((k) => a[k.field] === b[k.field]);
  const presetOf = (k: Kinds) => PRESETS.find((p) => same(apply(p.pick, k), k))?.id ?? "custom";
  const [p, setP] = useState(initial);
  const [preset, setPreset] = useState<string>(presetOf(initial.kinds));
  const set = <K extends keyof NotificationPrefsData>(k: K, v: NotificationPrefsData[K]) => setP((s) => ({ ...s, [k]: v }));
  const nothing = kinds.every((k) => !p.kinds[k.field]);
  const locked = kinds.filter((k) => k.locked);

  return (
    <ActionForm action={saveNotificationPrefs} className="card space-y-5 p-5">
      <div>
        <h2 className="font-semibold">Notifications par e-mail et sur l’appareil</h2>
        <p className="text-sm text-muted">
          Ces choix valent pour les e-mails (envoyés à <strong>{email}</strong>) et pour les notifications de vos appareils. Un message privé déclenche toujours une notification sur l’appareil.
        </p>
      </div>

      {free.length > 0 && (
        <fieldset className="overflow-hidden rounded-lg border border-line" aria-label="Quelles notifications recevoir">
          {[...PRESETS, { id: "custom", label: "Personnalisé", help: "Choisissez les types de notifications que vous voulez recevoir", pick: null }].map((o) => (
            <label key={o.id} className="flex cursor-pointer items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0 hover:bg-navy-50/60">
              <input
                type="radio"
                name="preset"
                value={o.id}
                checked={preset === o.id}
                onChange={() => {
                  setPreset(o.id);
                  if (o.pick) setP((s) => ({ ...s, kinds: apply(o.pick, s.kinds) }));
                }}
                className="size-4 accent-coral"
              />
              <span>
                <span className="block text-sm font-medium">{o.label}</span>
                <span className="block text-xs text-muted">{o.help}</span>
              </span>
            </label>
          ))}
        </fieldset>
      )}

      {preset === "custom" ? (
        <div className="space-y-1">
          {free.map((k) => (
            <Toggle key={k.field} name={k.field} checked={p.kinds[k.field]} onChange={(v) => setP((s) => ({ ...s, kinds: { ...s.kinds, [k.field]: v } }))} label={k.label} help={k.help} />
          ))}
        </div>
      ) : (
        free.map((k) => p.kinds[k.field] && <input key={k.field} type="hidden" name={k.field} value="on" />)
      )}

      {locked.length > 0 && (
        <div className="rounded-md bg-paper p-3 text-sm">
          <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-muted">Fixé par l’administrateur</p>
          <ul className="space-y-1">
            {locked.map((k) => (
              <li key={k.field} className="flex items-center justify-between gap-3">
                <span>{k.label}</span>
                <span className={`rounded-full px-2 py-0.5 text-xs ${k.defaultOn ? "bg-green-100 text-green-800" : "bg-gray-200 text-gray-700"}`}>{k.defaultOn ? "Toujours envoyé" : "Jamais envoyé"}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      <div className={`space-y-3 ${nothing ? "opacity-50" : ""}`}>
        <h3 className="text-sm font-semibold">Bloquer les e-mails</h3>
        <Toggle
          name="emailSkipWhenActive"
          checked={p.emailSkipWhenActive}
          onChange={(v) => set("emailSkipWhenActive", v)}
          label="Quand j’utilise IsoTeams"
          help="Pas d’e-mail si IsoTeams est ouvert et utilisé sur un de vos appareils depuis moins de 3 minutes."
        />
        <Toggle
          name="quietEnabled"
          checked={p.quietEnabled}
          onChange={(v) => set("quietEnabled", v)}
          label="Pendant la période de tranquillité"
          help="Les e-mails sont mis en attente, puis envoyés en un seul récapitulatif à la fin de la période (heure de Paris)."
        />
        {p.quietEnabled && (
          <div className="ml-8 space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <label htmlFor="quietStart">De</label>
              <input id="quietStart" name="quietStart" type="time" step={900} required value={p.quietStart} onChange={(e) => set("quietStart", e.target.value)} className="input !w-auto" />
              <label htmlFor="quietEnd">à</label>
              <input id="quietEnd" name="quietEnd" type="time" step={900} required value={p.quietEnd} onChange={(e) => set("quietEnd", e.target.value)} className="input !w-auto" />
            </div>
            <label className="flex cursor-pointer items-center gap-2 text-sm">
              <input type="checkbox" name="quietWeekend" checked={p.quietWeekend} onChange={(e) => set("quietWeekend", e.target.checked)} className="size-4 accent-coral" />
              Tout le week-end (samedi et dimanche)
            </label>
          </div>
        )}
      </div>

      {mailOff && <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-800">L’envoi d’e-mails est désactivé sur ce serveur : vos choix seront appliqués dès son activation.</p>}
      <div className="flex justify-end"><SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton></div>
    </ActionForm>
  );
}
