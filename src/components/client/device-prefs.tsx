"use client";

import { saveDevicePrefs } from "@/lib/admin-actions";
import { ActionForm, SubmitButton } from "@/components/client/forms";
import { PushDeviceCard } from "@/components/client/push";
import { FormSwitch } from "@/components/client/switch";

export type DeviceChannelInfo = { field: string; label: string; help: string; locked: boolean; value: boolean };

/** Canaux « sur l'appareil » laissés au choix de chacun ; ceux verrouillés par l'administrateur sont affichés à part. */
export function DevicePrefs({ channels, push }: { channels: DeviceChannelInfo[]; push: { vapidKey: string; devices: number } | null }) {
  const free = channels.filter((c) => !c.locked);
  const locked = channels.filter((c) => c.locked);
  return (
    <ActionForm action={saveDevicePrefs} className="card space-y-4 p-5">
      <div>
        <h2 className="font-semibold">Notifications sur l’appareil</h2>
        <p className="text-sm text-muted">S’applique à tous vos navigateurs et appareils.</p>
      </div>
      {free.map((c) => (
        <FormSwitch key={c.field} name={c.field} defaultChecked={c.value} label={<span className="font-medium">{c.label}</span>} description={c.help} />
      ))}
      {push && <PushDeviceCard vapidKey={push.vapidKey} devices={push.devices} />}
      {locked.length > 0 && (
        <div className="rounded-md bg-paper p-3 text-xs text-muted">
          <p className="mb-1 font-semibold uppercase tracking-wide">Fixé par l’administrateur</p>
          {locked.map((c) => (
            <p key={c.field}>
              {c.label} : <strong>{c.value ? "activé" : "désactivé"}</strong>
            </p>
          ))}
        </div>
      )}
      {free.length > 0 && (
        <div className="flex justify-end">
          <SubmitButton pendingText="Enregistrement…">Enregistrer</SubmitButton>
        </div>
      )}
    </ActionForm>
  );
}
