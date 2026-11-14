/**
 * BFF proxy `/api/astra/*` → mission API (see ../bff.ts for the contract).
 * Browser writes (client-api, outbox) and client reads go through here.
 */
import { configFromEnv, createForwarder } from "../bff";

const forward = createForwarder(configFromEnv());

export const GET = forward;
export const POST = forward;
export const PUT = forward;
export const PATCH = forward;
export const DELETE = forward;
