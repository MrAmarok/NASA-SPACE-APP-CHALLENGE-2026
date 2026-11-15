import { NextResponse, type NextRequest } from "next/server";
import { EXPIRED_PARAM, EXPIRED_VALUE, SESSION_COOKIE } from "./lib/server/cookies";

/**
 * Optimistic session check (cookie presence only; the mission server validates the token
 * on every /me/* call, and a 401 there sends the user back to the login flow).
 * - Signed-in screens without a session cookie → crew selection (/).
 * - /?session=expired (token rejected by the server) → clears the cookie, then /.
 * The crew screen (/) and /identification/* stay public.
 */
export function proxy(request: NextRequest) {
  const { pathname, searchParams } = request.nextUrl;

  if (pathname === "/") {
    if (searchParams.get(EXPIRED_PARAM) !== EXPIRED_VALUE) return NextResponse.next();
    const response = NextResponse.redirect(new URL("/", request.url));
    response.cookies.delete(SESSION_COOKIE);
    return response;
  }

  if (!request.cookies.get(SESSION_COOKIE)?.value) {
    return NextResponse.redirect(new URL("/", request.url));
  }
  return NextResponse.next();
}

export const config = {
  // The (app) route group, plus "/" for the expired-session cleanup.
  matcher: [
    "/",
    "/dashboard/:path*",
    "/vitals/:path*",
    "/sommeil/:path*",
    "/activite/:path*",
    "/environnement/:path*",
    "/risques/:path*",
    "/historique/:path*",
    "/parametres/:path*",
    "/questionnaire/:path*",
  ],
};
