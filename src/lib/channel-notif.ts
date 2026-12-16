/** Notifications d'un canal (lot C3), dans l'ordre du menu. */
export const CHANNEL_NOTIF_LEVELS = [
  { id: "all", label: "Toutes les publications et réponses", short: "Toutes" },
  { id: "posts", label: "Publications seulement", short: "Publications" },
  { id: "mentions", label: "Mentions seulement", short: "Mentions" },
  { id: "off", label: "Désactivé", short: "Désactivé" },
] as const;
export type ChannelNotifLevel = (typeof CHANNEL_NOTIF_LEVELS)[number]["id"];
