import { BlockList, isIP } from "node:net";

/**
 * Adresses que le serveur ne doit jamais contacter pour le compte d'une personne (calendriers ICS…) :
 * réseau local, boucle, liens locaux, métadonnées du nuage, plages réservées (audit du 23/12/2026).
 * Une IPv4 cachée dans une IPv6 (::ffff:a.b.c.d, 64:ff9b::/96, ::a.b.c.d…) est d'abord ramenée à l'IPv4.
 */
const blocked = new BlockList();
for (const [net, bits] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10],
  ["127.0.0.0", 8],
  ["169.254.0.0", 16],
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.88.99.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 3],
] as const)
  blocked.addSubnet(net, bits, "ipv4");
for (const [net, bits] of [
  ["::", 128],
  ["::1", 128],
  ["100::", 64],
  ["2001::", 23],
  ["2001:db8::", 32],
  ["2002::", 16],
  ["fc00::", 7],
  ["fe80::", 10],
  ["fec0::", 10],
  ["ff00::", 8],
] as const)
  blocked.addSubnet(net, bits, "ipv6");

/** Développe une IPv6 en 8 groupes de 16 bits (forme « ::a.b.c.d » comprise). null si illisible. */
function ipv6Groups(ip: string): number[] | null {
  let v = ip.toLowerCase().replace(/%.*$/, "");
  const dotted = v.match(/(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) {
    const p = dotted[1].split(".").map(Number);
    if (p.some((n) => n > 255)) return null;
    v = v.slice(0, -dotted[1].length) + `${((p[0] << 8) | p[1]).toString(16)}:${((p[2] << 8) | p[3]).toString(16)}`;
  }
  const halves = v.split("::");
  if (halves.length > 2) return null;
  const head = halves[0] ? halves[0].split(":") : [];
  const tail = halves.length === 2 && halves[1] ? halves[1].split(":") : [];
  const fill = halves.length === 2 ? 8 - head.length - tail.length : 0;
  const all = [...head, ...Array(Math.max(0, fill)).fill("0"), ...tail];
  if (all.length !== 8) return null;
  const g = all.map((x) => parseInt(x, 16));
  return g.some((n) => Number.isNaN(n) || n < 0 || n > 0xffff) ? null : g;
}

/** IPv4 portée par une IPv6 (mappée, compatible, NAT64, 6to4…), sinon null. */
function embeddedIpv4(g: number[]): string | null {
  const v4 = (hi: number, lo: number) => `${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`;
  const zero = (from: number, to: number) => g.slice(from, to).every((n) => n === 0);
  if (zero(0, 5) && g[5] === 0xffff) return v4(g[6], g[7]); // ::ffff:a.b.c.d
  if (zero(0, 4) && g[4] === 0xffff && g[5] === 0) return v4(g[6], g[7]); // ::ffff:0:a.b.c.d
  if (zero(0, 6)) return v4(g[6], g[7]); // ::a.b.c.d (compatible, déprécié)
  if (g[0] === 0x64 && g[1] === 0xff9b && zero(2, 6)) return v4(g[6], g[7]); // 64:ff9b::/96 (NAT64)
  if (g[0] === 0x64 && g[1] === 0xff9b && g[2] === 1) return v4(g[6], g[7]); // 64:ff9b:1::/48
  if (g[0] === 0x2002) return v4(g[1], g[2]); // 6to4
  return null;
}

/** Adresse privée, locale ou réservée : refusée. Une adresse illisible est refusée aussi. */
export function privateAddress(ip: string): boolean {
  const kind = isIP(ip);
  if (kind === 4) return blocked.check(ip, "ipv4");
  if (kind !== 6) return true;
  const g = ipv6Groups(ip);
  if (!g) return true;
  // IPv4 mappée (::ffff:a.b.c.d) : jugée comme l'IPv4. Les autres IPv4 cachées (NAT64, 6to4, compatible) : refusées,
  // le serveur dispose d'une connexion IPv4 et n'en a jamais besoin.
  const mapped = g.slice(0, 5).every((n) => n === 0) && g[5] === 0xffff;
  const v4 = embeddedIpv4(g);
  if (v4) return mapped ? blocked.check(v4, "ipv4") : true;
  const norm = g.map((n) => n.toString(16)).join(":");
  return blocked.check(norm, "ipv6");
}
