/**
 * Session cookie names, shared by proxy.ts (optimistic check) and the session helpers.
 * Kept free of "server-only" so that the proxy bundle can import it.
 */

/** httpOnly cookie holding the Bearer token returned by POST /auth/crew-login. */
export const SESSION_COOKIE = "astra_session";

/**
 * httpOnly cookie with the signed-in profile ({ code, role, ... }). It outlives the session:
 * the crew screen highlights the last profile used on this station.
 */
export const PROFILE_COOKIE = "astra_profile";

/** Session value of an offline demo login (no token: mock data only). */
export const OFFLINE_SESSION = "offline";

/** Query flag set when the mission server rejected the token: proxy.ts clears the cookie. */
export const EXPIRED_PARAM = "session";
export const EXPIRED_VALUE = "expired";
