const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function appUrl() {
  return (process.env.APP_URL ?? process.env.AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

/** whole : citation gardée entière (résumé du lundi) au lieu des 600 premiers caractères. */
export type MailContent = { title: string; intro: string; quote?: string; whole?: boolean; cta: string; href: string };

// Paramètre et non ancre : une ancre se perd quand il faut d'abord se connecter.
const prefsUrl = () => appUrl() + "/compte?section=notifications";

/** Bouton corail commun aux e-mails. */
const button = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:#f2535f;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:600">${esc(label)}</a>`;

/** Cadre HTML commun : bandeau marine, contenu, pied de page avec le lien vers les préférences. */
function layout(content: string, footer: string) {
  return `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f5f7;font-family:Segoe UI,Arial,sans-serif;color:#1d2433">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:8px;overflow:hidden">
<tr><td style="background:#1e304f;color:#fff;padding:14px 24px;font-weight:600;font-size:15px">IsoTeams</td></tr>
<tr><td style="padding:24px">
${content}
</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #eceef2;font-size:12px;color:#6b7280">${footer} <a href="${esc(prefsUrl())}" style="color:#6b7280">Gérer mes notifications</a></td></tr>
</table></td></tr></table></body></html>`;
}

/** Récapitulatif envoyé à la fin de la période de tranquillité. */
export function renderDigest(items: { subject: string; href: string | null }[]) {
  const n = items.length;
  const title = `${n} notification${n > 1 ? "s" : ""} pendant votre pause ou votre période de tranquillité`;
  const list = items
    .map((i) => `<li style="margin:0 0 10px">${i.href ? `<a href="${esc(appUrl() + i.href)}" style="color:#1e304f;font-weight:600">${esc(i.subject)}</a>` : esc(i.subject)}</li>`)
    .join("");
  const html = layout(
    `<h1 style="margin:0 0 12px;font-size:18px">${title}</h1>
<ul style="margin:0 0 20px;padding-left:18px;font-size:14px;line-height:1.5">${list}</ul>
${button(appUrl() + "/activite", "Ouvrir IsoTeams")}`,
    "Récapitulatif des notifications reçues pendant votre pause ou votre période de tranquillité.",
  );
  const text = `${title}\n\n${items.map((i) => `- ${i.subject}${i.href ? ` : ${appUrl() + i.href}` : ""}`).join("\n")}\n\n--\nGérer mes notifications : ${prefsUrl()}\n`;
  return { subject: `IsoTeams : ${n} notification${n > 1 ? "s" : ""} en attente`, html, text };
}

/** E-mail de notification : titre, contexte, citation du message (600 caractères max), bouton vers le contenu. */
export function renderMail(c: MailContent) {
  const url = appUrl() + c.href;
  const quote = c.quote && c.whole ? c.quote.slice(0, 5000) : c.quote ? c.quote.slice(0, 600) + (c.quote.length > 600 ? "…" : "") : "";
  const html = layout(
    `<h1 style="margin:0 0 12px;font-size:18px">${esc(c.title)}</h1>
<p style="margin:0 0 16px;font-size:14px;line-height:1.5">${esc(c.intro)}</p>
${quote ? `<div style="border-left:3px solid #f2535f;background:#f8f8fa;padding:10px 14px;margin:0 0 20px;font-size:14px;line-height:1.5;white-space:pre-wrap">${esc(quote)}</div>` : ""}
${button(url, c.cta)}`,
    "Vous recevez cet e-mail car les notifications par e-mail sont activées sur votre compte.",
  );
  const text = `${c.title}\n\n${c.intro}\n${quote ? `\n« ${quote} »\n` : ""}\n${c.cta} : ${url}\n\n--\nGérer mes notifications : ${prefsUrl()}\n`;
  return { html, text };
}
