/**
 * Services push autorisés : le serveur n'envoie des requêtes qu'à ces hôtes, jamais à une adresse
 * arbitraire fournie par un navigateur (sinon un compte connecté pourrait faire appeler n'importe quelle URL).
 * Google (Chrome, Edge Android, Android), Mozilla (Firefox), Apple (Safari, iOS), Microsoft (Edge Windows).
 */
const ALLOWED = [/^fcm\.googleapis\.com$/, /(^|\.)push\.services\.mozilla\.com$/, /(^|\.)push\.apple\.com$/, /(^|\.)notify\.windows\.com$/];

export function isPushEndpointAllowed(endpoint: string): boolean {
  let url: URL;
  try {
    url = new URL(endpoint);
  } catch {
    return false;
  }
  return url.protocol === "https:" && url.port === "" && ALLOWED.some((re) => re.test(url.hostname));
}
