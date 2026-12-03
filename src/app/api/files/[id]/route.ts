import { auth } from "@/auth";
import { db } from "@/lib/db";
import { getStorage } from "@/lib/storage";

export async function GET(req: Request, ctx: RouteContext<"/api/files/[id]">) {
  const { id } = await ctx.params;
  const session = await auth();
  const userId = session?.user?.id;
  if (!userId) return new Response("Unauthorized", { status: 401 });

  const file = await db.file.findUnique({ where: { id }, include: { team: true } });
  if (!file) return new Response("Not found", { status: 404 });
  const member = await db.membership.findUnique({ where: { userId_teamId: { userId, teamId: file.teamId } } });
  if (!member && file.team.visibility !== "PUBLIC") return new Response("Not found", { status: 404 });

  const data = await getStorage().get(file.storageKey);
  if (!data) return new Response("File content missing", { status: 410 });

  const download = new URL(req.url).searchParams.get("download") === "1";
  // Never render user-uploaded HTML/SVG inline as a document on our origin.
  const risky = /html|xml|svg|javascript/.test(file.mimeType);
  const disposition = download || (risky && !file.mimeType.startsWith("image/svg")) ? "attachment" : "inline";
  return new Response(new Uint8Array(data), {
    headers: {
      "Content-Type": file.mimeType,
      "Content-Length": String(data.length),
      "Content-Disposition": `${disposition}; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      "Content-Security-Policy": "default-src 'none'; img-src 'self' data:; style-src 'unsafe-inline'; sandbox",
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": "private, max-age=300",
    },
  });
}
