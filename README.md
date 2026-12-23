# Mealio – Catering Service Management Platform (Server)

Express and MongoDB REST API for Mealio.

- **Live API:** <https://mealio-server.vercel.app>
- **Client repository:** <https://github.com/asm-saim/mealio-client>
- **Live site:** <https://mealio-client.vercel.app>

## Purpose
Provides packages, bookings, payments, analytics, notifications and the AI assistant, with
JWT verification (Better Auth keys via JWKS) and role-based access control.

## Key features
- JWT verification with `jose` against Better Auth's JWKS, with role and account status checked in the database on every request
- Admin, manager and customer authorization middleware and ownership checks
- Packages API with backend search, filtering, sorting and pagination
- Bookings with server-calculated totals and package snapshots, forward-only event workflow
- Stripe Checkout with server-side verification, signed webhooks and duplicate-payment protection
- MongoDB aggregation pipelines for dashboard analytics
- Gemini-powered assistant grounded in live package data (API key stays on the server)
- Request validation with zod, rate limiting, helmet and CORS

## Tech stack
Node.js, Express, TypeScript, MongoDB, Stripe, Google Gemini.

## npm packages used
**Dependencies**
- @google/genai
- cors
- dotenv
- express
- express-rate-limit
- helmet
- jose
- mongodb
- morgan
- stripe
- zod

**Dev dependencies**
- @types/cors
- @types/express
- @types/morgan
- @types/node
- tsx
- typescript

## Environment variables
Copy `.env.example` to `.env`. Names only, never commit real values.

| Name | Purpose |
|---|---|
| `PORT`, `NODE_ENV` | Server settings |
| `CLIENT_URL` | Allowed browser origin(s), comma separated |
| `MONGODB_URI` | MongoDB connection string |
| `AUTH_ISSUER`, `AUTH_JWKS_URL` | Where to verify Better Auth tokens |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | Payments |
| `PAYMENT_CURRENCY`, `BDT_PER_USD` | Payment currency settings |
| `GEMINI_API_KEY`, `GEMINI_MODEL` | AI assistant |

## Scripts
`npm run dev`, `npm run build`, `npm run lint`, `npm run db:indexes`, `npm run db:seed`, `npm run db:demo`, `npm run db:demo:clear`

The live database contains demo bookings and transactions (`isDemo: true`) so the dashboards have data; remove them with `npm run db:demo:clear`.

## API overview
| Area | Base path |
|---|---|
| Public catalog | `/api/packages`, `/api/categories`, `/api/stats`, `/api/reviews`, `/api/contact` |
| Bookings | `/api/bookings` |
| Payments | `/api/payments` (webhook: `/api/payments/webhook`) |
| Notifications and profile | `/api/notifications`, `/api/me` |
| Analytics | `/api/analytics/{customer,manager,admin}` |
| Admin | `/api/admin/*` |
| AI assistant | `/api/ai/chat` |
