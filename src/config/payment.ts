import { env } from "./env.js";

export const GATEWAY_CURRENCY = env.PAYMENT_CURRENCY; // "bdt" | "usd"

// Stripe allows up to 8 digits in the smallest currency unit per charge
const MAX_MINOR_UNITS = 99_999_999;

/** Our amounts are whole BDT. Returns the amount in the gateway currency's minor unit. */
export function toGatewayMinor(amountBdt: number): number {
  const major = GATEWAY_CURRENCY === "bdt" ? amountBdt : amountBdt / env.BDT_PER_USD;
  return Math.round(major * 100);
}

/** Largest booking total (in BDT) that can be paid online */
export const MAX_PAYABLE_BDT =
  GATEWAY_CURRENCY === "bdt"
    ? Math.floor(MAX_MINOR_UNITS / 100)
    : Math.floor((MAX_MINOR_UNITS / 100) * env.BDT_PER_USD);