import { NextResponse, type NextRequest } from "next/server";

// Cheap gate: bounce visitors with no session cookie to /login.
// Real verification happens server-side in requireUser().
const SESSION_COOKIES = ["authjs.session-token", "__Secure-authjs.session-token"];

export function proxy(request: NextRequest) {
  const hasSession = SESSION_COOKIES.some((c) => request.cookies.has(c));
  if (!hasSession) {
    const url = new URL("/login", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/accueil/:path*", "/absences/:path*", "/teams/:path*", "/files/:path*", "/t/:path*", "/activite/:path*", "/recherche/:path*", "/conversations/:path*", "/admin/:path*", "/compte/:path*", "/agenda/:path*", "/taches/:path*"],
};
