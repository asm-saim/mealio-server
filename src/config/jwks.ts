import { createRemoteJWKSet } from "jose";
import { env } from "./env.js";

export const jwks = createRemoteJWKSet(new URL(env.AUTH_JWKS_URL), {
  cacheMaxAge: 10 * 60 * 1000, // keep keys 10 minutes
  cooldownDuration: 15 * 1000, // don't refetch more than once per 15s on unknown kid
  timeoutDuration: 5000,
});