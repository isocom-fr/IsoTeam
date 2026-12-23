import "server-only";
import { cache } from "react";
import { db } from "@/lib/db";

/**
 * Notifications sur l'appareil, réglables par l'administrateur :
 * - enabled : canal actif pour tout le monde (sinon masqué partout, y compris dans « Mon compte ») ;
 * - defaultOn / locked : valeur par défaut, éventuellement imposée, comme pour les e-mails.
 */
export const DEVICE_CHANNELS = [
  {
    channel: "tab",
    field: "notifTab",
    label: "Pastille dans l’onglet du navigateur",
    help: "Le nombre de notifications et de conversations non lues s’affiche sur l’icône de l’onglet et dans son titre, par exemple « (3) IsoTeams ».",
  },
  {
    channel: "push",
    field: "notifPush",
    label: "Notifications système",
    help: "Mentions, réponses, messages privés, ajout à une équipe et tâches s’affichent à l’écran (en bas à droite sous Windows, en haut à droite sur Mac, sur l’écran verrouillé du téléphone), même IsoTeams fermé. Pas de notification si IsoTeams est ouvert et utilisé, ni pendant la période de tranquillité.",
  },
  {
    channel: "preview",
    field: "notifPreview",
    label: "Afficher l’aperçu du message dans les notifications",
    help: "Désactivé, la notification système indique seulement « Marine vous a écrit » ou « Marine vous a mentionné », sans le texte : utile sur un écran verrouillé visible des autres.",
  },
  {
    channel: "icon",
    field: "notifIcon",
    label: "Pastille sur l’icône de l’application",
    help: "Le nombre de non-lus s’affiche sur l’icône d’IsoTeams installé (écran d’accueil de l’iPhone, barre des tâches ou Dock). Sur Android, le téléphone affiche un point à la place du nombre.",
  },
] as const;

export type DeviceChannel = (typeof DEVICE_CHANNELS)[number]["channel"];
export type DeviceField = (typeof DEVICE_CHANNELS)[number]["field"];
export type DevicePolicyValue = { enabled: boolean; defaultOn: boolean; locked: boolean };
export type DevicePolicies = Record<DeviceChannel, DevicePolicyValue>;
type Prefs = Partial<Record<DeviceField, boolean | null>>;

/** Lu une seule fois par requête (la mise en page et la page le demandent toutes les deux, audit React du 23/12/2026). */
export const getDevicePolicies = cache(async (): Promise<DevicePolicies> => {
  const rows = await db.devicePolicy.findMany();
  const out = {} as DevicePolicies;
  for (const c of DEVICE_CHANNELS) {
    const r = rows.find((x) => x.channel === c.channel);
    out[c.channel] = { enabled: r?.enabled ?? true, defaultOn: r?.defaultOn ?? true, locked: r?.locked ?? false };
  }
  return out;
});

/** Le canal est-il actif pour cette personne ? Coupé par l'administrateur : non ; verrouillé : la valeur imposée. */
export function wantsDevice(user: Prefs, channel: DeviceChannel, policies: DevicePolicies): boolean {
  const p = policies[channel];
  if (!p.enabled) return false;
  if (p.locked) return p.defaultOn;
  const field = DEVICE_CHANNELS.find((c) => c.channel === channel)!.field;
  return user[field] ?? p.defaultOn;
}
