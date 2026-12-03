"use client";

import { useState } from "react";
import { saveNotificationPrefs } from "@/lib/admin-actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";

type Kinds = { emailOnMention: boolean; emailOnReply: boolean; emailOnChat: boolean; emailOnTeamAdded: boolean };
export type NotificationPrefsData = Kinds & {
  emailSkipWhenActive: boolean;
  quietEnabled: boolean;
  quietStart: string;
  quietEnd: string;
  quietWeekend: boolean;
};

const KINDS: { name: keyof Kinds; label: string; help: string }[] = [
  { name: "emailOnMention", label: "On me mentionne", help: "Quelqu’un écrit @votre nom dans un canal." },
  { name: "emailOnReply", label: "On répond à mes publications", help: "Réponse à une publication que vous avez lancée ou à laquelle vous avez répondu." },
  { name: "emailOnChat", label: "Je reçois un message privé", help: "Un e-mail au plus toutes les 30 minutes par conversation." },
  { name: "emailOnTeamAdded", label: "On m’ajoute à une équipe", help: "Un propriétaire ou un administrateur vous donne accès à une équipe." },
];

const PRESETS = [
  { id: "all", label: "Toutes les activités", help: "Mentions, réponses, messages privés, ajout à une équipe", value: { emailOnMention: true, emailOnReply: true, emailOnChat: true, emailOnTeamAdded: true } },
  { id: "direct", label: "Messages privés et mentions", help: "Ce qui vous est adressé directement", value: { emailOnMention: true, emailOnReply: false, emailOnChat: true, emailOnTeamAdded: false } },
  { id: "none", label: "Aucun e-mail", help: "Tout est désactivé", value: { emailOnMention: false, emailOnReply: false, emailOnChat: false, emailOnTeamAdded: false } },
] as const;

const same = (a: Kinds, b: Kinds) => KINDS.every((k) => a[k.name] === b[k.name]);
const presetOf = (k: Kinds) => PRESETS.find((p) => same(p.value, k))?.id ?? "custom";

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

export function NotificationPrefs({ initial, email, mailOff }: { initial: NotificationPrefsData; email: string; mailOff: boolean }) {
  const [p, setP] = useState(initial);
  const [preset, setPreset] = useState<string>(presetOf(initial));
  const set = <K extends keyof NotificationPrefsData>(k: K, v: NotificationPrefsData[K]) => setP((s) => ({ ...s, [k]: v }));
  const nothing = preset === "none";

  return (
    <ActionForm action={saveNotificationPrefs} className="card space-y-5 p-5">
      <div>
        <h2 className="font-semibold">Notifications par e-mail</h2>
        <p className="text-sm text-muted">Envoyées à <strong>{email}</strong>.</p>
      </div>

      <fieldset className="overflow-hidden rounded-lg border border-line" aria-label="Quels e-mails recevoir">
        {[...PRESETS, { id: "custom", label: "Personnalisé", help: "Choisissez les types d’e-mails que vous voulez recevoir", value: null }].map((o) => (
          <label key={o.id} className="flex cursor-pointer items-center gap-3 border-b border-line px-3 py-2.5 last:border-b-0 hover:bg-navy-50/60">
            <input
              type="radio"
              name="preset"
              value={o.id}
              checked={preset === o.id}
              onChange={() => {
                setPreset(o.id);
                if (o.value) setP((s) => ({ ...s, ...o.value }));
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

      {preset === "custom" ? (
        <div className="space-y-1">
          {KINDS.map((k) => (
            <Toggle key={k.name} name={k.name} checked={p[k.name]} onChange={(v) => set(k.name, v)} label={k.label} help={k.help} />
          ))}
        </div>
      ) : (
        KINDS.map((k) => p[k.name] && <input key={k.name} type="hidden" name={k.name} value="on" />)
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
