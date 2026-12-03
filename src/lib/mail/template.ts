const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

export function appUrl() {
  return (process.env.APP_URL ?? process.env.AUTH_URL ?? "http://localhost:3000").replace(/\/+$/, "");
}

export type MailContent = { title: string; intro: string; quote?: string; cta: string; href: string };

/** Gabarit HTML commun : bandeau marine, citation, bouton corail, lien vers les préférences. */
/** Récapitulatif envoyé à la fin de la période de tranquillité. */
export function renderDigest(items: { subject: string; href: string | null }[]) {
  const n = items.length;
  const list = items
    .map((i) => `<li style="margin:0 0 10px">${i.href ? `<a href="${esc(appUrl() + i.href)}" style="color:#1e3151;font-weight:600">${esc(i.subject)}</a>` : esc(i.subject)}</li>`)
    .join("");
  const prefs = appUrl() + "/compte#notifications";
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f5f7;font-family:Segoe UI,Arial,sans-serif;color:#1d2433">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:8px;overflow:hidden">
<tr><td style="background:#1e3151;color:#fff;padding:14px 24px;font-weight:600;font-size:15px">IsoTeams</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 12px;font-size:18px">${n} notifications pendant votre période de tranquillité</h1>
<ul style="margin:0 0 20px;padding-left:18px;font-size:14px;line-height:1.5">${list}</ul>
<a href="${esc(appUrl() + "/activite")}" style="display:inline-block;background:#eb6a65;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:600">Ouvrir IsoTeams</a>
</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #eceef2;font-size:12px;color:#6b7280">Récapitulatif des notifications reçues pendant votre période de tranquillité. <a href="${esc(prefs)}" style="color:#6b7280">Gérer mes notifications</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = `${n} notifications pendant votre période de tranquillité\n\n${items.map((i) => `- ${i.subject}${i.href ? ` : ${appUrl() + i.href}` : ""}`).join("\n")}\n\n--\nGérer mes notifications : ${prefs}\n`;
  return { subject: `IsoTeams : ${n} notifications en attente`, html, text };
}

export function renderMail(c: MailContent) {
  const url = appUrl() + c.href;
  const prefs = appUrl() + "/compte#notifications";
  const quote = c.quote ? c.quote.slice(0, 600) + (c.quote.length > 600 ? "…" : "") : "";
  const html = `<!doctype html><html lang="fr"><body style="margin:0;background:#f4f5f7;font-family:Segoe UI,Arial,sans-serif;color:#1d2433">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#fff;border-radius:8px;overflow:hidden">
<tr><td style="background:#1e3151;color:#fff;padding:14px 24px;font-weight:600;font-size:15px">IsoTeams</td></tr>
<tr><td style="padding:24px">
<h1 style="margin:0 0 12px;font-size:18px">${esc(c.title)}</h1>
<p style="margin:0 0 16px;font-size:14px;line-height:1.5">${esc(c.intro)}</p>
${quote ? `<div style="border-left:3px solid #eb6a65;background:#f8f8fa;padding:10px 14px;margin:0 0 20px;font-size:14px;line-height:1.5;white-space:pre-wrap">${esc(quote)}</div>` : ""}
<a href="${esc(url)}" style="display:inline-block;background:#eb6a65;color:#fff;text-decoration:none;padding:10px 18px;border-radius:6px;font-size:14px;font-weight:600">${esc(c.cta)}</a>
</td></tr>
<tr><td style="padding:14px 24px;border-top:1px solid #eceef2;font-size:12px;color:#6b7280">Vous recevez cet e-mail car les notifications par e-mail sont activées sur votre compte. <a href="${esc(prefs)}" style="color:#6b7280">Gérer mes notifications</a></td></tr>
</table></td></tr></table></body></html>`;
  const text = `${c.title}\n\n${c.intro}\n${quote ? `\n« ${quote} »\n` : ""}\n${c.cta} : ${url}\n\n--\nGérer mes notifications : ${prefs}\n`;
  return { html, text };
}
