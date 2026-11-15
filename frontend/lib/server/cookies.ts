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

/**
 * httpOnly, encrypted cookie with the device sync credentials (lib/server/sync-jar.ts): tokens
 * kept at logout while writes were queued, PINs of offline logins to check once online.
 */
export const SYNC_COOKIE = "astra_sync";

/**
 * httpOnly, encrypted cookie with a PIN verifier per astronaut who signed in online on this
 * station (lib/server/crew-pins.ts): what an offline sign-in is checked against.
 */
export const CREW_PINS_COOKIE = "astra_crew_pins";

/** Request header set by the outbox: the astronaut code a queued write belongs to (BFF picks the credential). */
export const OWNER_HEADER = "x-astra-owner";

/** Query flag set when the mission server rejected the token: proxy.ts clears the cookie. */
export const EXPIRED_PARAM = "session";
export const EXPIRED_VALUE = "expired";
