# Production deployment

## Render environment

Set these variables in the Render service. Never paste secrets into source control.

```env
NODE_ENV=production
PORT=5000
MONGO_URI=<production MongoDB connection string>
JWT_SECRET=<long random secret>
JWT_EXPIRES_IN=7d
BCRYPT_SALT_ROUNDS=12

CLIENT_URL=https://ACTUAL-FRONTEND-VERCEL-DOMAIN
CLIENT_URLS=https://ACTUAL-FRONTEND-VERCEL-DOMAIN

RATE_LIMIT_WINDOW_MS=900000
RATE_LIMIT_MAX_REQUEST=500
OTP_EXPIRES_MIN=10
OTP_RESEND_COOLDOWN_SECONDS=60

EMAIL_USER=<mailbox user>
EMAIL_PASS=<mailbox app password>
GROQ_API_KEY=<optional>
GROQ_MODEL=<optional>
MONGOOSE_AUTO_INDEX=false
```

For a non-Gmail mailbox, also set `SMTP_HOST`, `SMTP_PORT`, and optionally
`FROM_EMAIL`. `GROQ_API_KEY` is optional; `/api/ai/chat` returns a safe 503 when
it is absent.

Replace `ACTUAL-FRONTEND-VERCEL-DOMAIN` with the stable production deployment
shown in the Vercel project settings. Do not use a preview URL.

## Deployment order

1. Back up the production database.
2. Deploy this branch to a one-off/staging Render service with production-like
   variables.
3. Run the migration described in `docs/SCHEMA_MIGRATION.md`.
4. Deploy the application with `MONGOOSE_AUTO_INDEX=false`.
5. Verify `GET /api/health` returns 200 and `GET /api/ready` returns 200.
6. Send a CORS preflight from the exact production frontend origin.
7. Smoke-test user and college login, college event creation, accepted
   mentorship chat, and notification reads.
8. Roll back the Render deploy if readiness or smoke tests fail. Schema additions
   are backward-compatible, but restore the backup before undoing migrated data.

Render sends `SIGTERM` during replacement deployments. The server stops
accepting traffic, closes Socket.IO and HTTP, disconnects MongoDB, and exits
after cleanup or a ten-second safety timeout.
