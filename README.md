# Equipment Rental Platform (Server)

The Express and MongoDB API for the Equipment Rental Platform.

**Live API:** https://equipment-rental-server-nine.vercel.app/  
**Client repository:** https://github.com/sakibrafi2002/equipment-rental-client  
**Live site:** https://equipment-rental-server-3ppr.vercel.app/

## Purpose

Provides the secured REST API for equipment, bookings, payments, favorites, reviews, profiles, analytics and administration.

## Key features

- JWT verification with BetterAuth's public keys (JWKS) and role middlewares: verifyToken, verifyRenter, verifyOwner, verifyAdmin
- Server-side search, filtering, sorting and pagination for equipment
- Bookings with availability check, atomic stock reservation and price calculation
- Stripe Checkout payments, payment confirmation and a payments collection
- Admin and owner analytics with MongoDB aggregation
- Scheduled jobs (node-cron or a secured endpoint) that complete finished bookings and settle abandoned ones
- Email notifications (Nodemailer) when a booking is completed

## Tech stack and npm packages

Node.js, Express, TypeScript, mongodb, jose, stripe, node-cron, nodemailer, cors, dotenv, tsx.

## Run locally

```bash
npm install
cp .env.example .env   # then fill in the values
npm run dev
```

Seed sample data (after the client's `npm run seed`): `npm run seed:equipment` and `npm run seed:reviews`.

## Environment variables

See `.env.example`: `PORT`, `MONGODB_URI`, `DB_NAME`, `CLIENT_URL`, `AUTH_JWKS_URL`, `AUTH_ISSUER`, `AUTH_AUDIENCE`, `STRIPE_SECRET_KEY`, `SMTP_*`, `EMAIL_FROM`, `ENABLE_CRON`, `CRON_SECRET`, `ABANDONED_AFTER_MINUTES`.

## Deployment note

Deployed on Vercel as a serverless function. A GitHub Actions workflow calls `POST /api/jobs/run` every 10 minutes with the `CRON_SECRET`.
