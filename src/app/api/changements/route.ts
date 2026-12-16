import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { apiUser } from "@/lib/session";
import { fingerprint } from "@/lib/changes";

/** GET ?portee=c:<id>|ch:<id>|fil:<id> : empreinte courte de ce qui a changé (lot C6, rechargement intelligent). */
export async function GET(req: Request) {
  const user = await apiUser();
  if (!user) return NextResponse.json({ error: "Connectez-vous d’abord." }, { status: 401 });
  const scope = new URL(req.url).searchParams.get("portee");
  const safe = scope && /^(c|ch|fil):[a-z0-9]{6,40}$/.test(scope) ? scope : null;
  const v = createHash("sha1").update(await fingerprint(user.id, safe)).digest("base64url").slice(0, 16);
  return NextResponse.json({ v }, { headers: { "Cache-Control": "no-store" } });
}
