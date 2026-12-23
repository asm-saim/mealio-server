
import "dotenv/config";
import { z } from "zod";

const schema = z.object({
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
  PORT: z.coerce.number().default(5000),
  CLIENT_URL: z.string().min(1),

  PAYMENT_CURRENCY: z.enum(["bdt", "usd"]).default("bdt"),
  BDT_PER_USD: z.coerce.number().positive().default(122),

  MONGODB_URI: z.string().min(1, "MONGODB_URI is required"),

  // BetterAuth JWT verification
  AUTH_ISSUER: z
    .string()
    .url("AUTH_ISSUER is required")
    .transform((v) => v.replace(/\/+$/, "")),

  AUTH_JWKS_URL: z.string().url("AUTH_JWKS_URL is required"),

  // Optional integrations
  STRIPE_SECRET_KEY: z.string().optional(),
  STRIPE_WEBHOOK_SECRET: z.string().optional(),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_MODEL: z.string().min(1).default("gemini-3.5-flash-lite"),
});

const parsed = schema.safeParse(process.env);

if (!parsed.success) {
  console.error("Invalid environment variables:");

  for (const issue of parsed.error.issues) {
    console.error(` - ${issue.path.join(".")}: ${issue.message}`);
  }

  process.exit(1);
}

export const env = parsed.data;

// First entry of CLIENT_URL: where Stripe sends customers back after paying
export const clientOrigin = env.CLIENT_URL.split(",")[0].trim().replace(/\/+$/, "");
