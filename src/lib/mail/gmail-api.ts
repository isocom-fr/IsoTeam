import "server-only";
import nodemailer from "nodemailer";

/**
 * Envoi par l'API Gmail, sans mot de passe ni clé stockée :
 * le compte de service du serveur (identité Google de Cloud Run) signe un jeton grâce à l'API IAM Credentials,
 * et la délégation à l'échelle du domaine (console d'administration, champ gmail.send) l'autorise à envoyer
 * au nom de GMAIL_SENDER (par exemple contact@iso-com.fr).
 */
const METADATA = "http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default";
const SCOPE = "https://www.googleapis.com/auth/gmail.send";

let cached: { token: string; until: number } | null = null;

async function metadata(path: string) {
  const r = await fetch(`${METADATA}/${path}`, { headers: { "Metadata-Flavor": "Google" }, cache: "no-store" });
  if (!r.ok) throw new Error(`Serveur de métadonnées : ${r.status}`);
  return r.text();
}

/** Jeton d'accès Gmail au nom de l'expéditeur, valable une heure (gardé 50 minutes). */
async function gmailToken(sender: string) {
  if (cached && cached.until > Date.now()) return cached.token;
  const [email, own] = await Promise.all([metadata("email"), metadata("token").then((t) => (JSON.parse(t) as { access_token: string }).access_token)]);
  const now = Math.floor(Date.now() / 1000);
  const claims = { iss: email, sub: sender, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 };
  const signed = await fetch(`https://iamcredentials.googleapis.com/v1/projects/-/serviceAccounts/${encodeURIComponent(email)}:signJwt`, {
    method: "POST",
    headers: { Authorization: `Bearer ${own}`, "Content-Type": "application/json" },
    body: JSON.stringify({ payload: JSON.stringify(claims) }),
  });
  if (!signed.ok) throw new Error(`Signature du jeton refusée (${signed.status}) : ${(await signed.text()).slice(0, 300)}`);
  const { signedJwt } = (await signed.json()) as { signedJwt: string };
  const exchanged = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: signedJwt }),
  });
  if (!exchanged.ok) throw new Error(`Délégation Gmail refusée (${exchanged.status}) : ${(await exchanged.text()).slice(0, 300)}`);
  const { access_token } = (await exchanged.json()) as { access_token: string };
  cached = { token: access_token, until: Date.now() + 50 * 60_000 };
  return access_token;
}

const builder = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: "unix" });

/** Construit le message (MIME) puis l'envoie par l'API Gmail. */
export async function sendWithGmailApi(mail: { from: string; to: string; subject: string; html: string; text: string }) {
  const sender = process.env.GMAIL_SENDER;
  if (!sender) throw new Error("MAIL_DRIVER=gmail exige GMAIL_SENDER.");
  const built = await builder.sendMail(mail);
  const raw = Buffer.from(built.message as Buffer).toString("base64url");
  const token = await gmailToken(sender);
  const r = await fetch(`https://gmail.googleapis.com/gmail/v1/users/${encodeURIComponent(sender)}/messages/send`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ raw }),
  });
  if (r.status === 401) cached = null;
  if (!r.ok) throw new Error(`Gmail a refusé l’envoi (${r.status}) : ${(await r.text()).slice(0, 300)}`);
}
