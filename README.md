# Time-Off Microservice

NestJS-based microservice to manage time-off balances, requests, synchronization, and audit events.

## Tech Stack

- NestJS
- TypeORM + SQLite
- Jest + Supertest
- class-validator / class-transformer

## Prerequisites

- Node.js 20+ (recommended LTS)
- npm 10+

## Installation

1. Install dependencies:

```bash
npm install
```

2. Create your `.env` file (you can copy from `.env.example`):

```bash
cp .env.example .env
```

3. Ensure at least these variables are set:

```bash
HCM_BASE_URL=http://localhost:3001
HCM_AUTH_TOKEN=local-dev-token
HCM_WEBHOOK_SECRET=super-secret-key
HCM_TIMEOUT_MS=3000
HCM_MAX_RETRIES=3
STALE_THRESHOLD_MINUTES=60
CRON_RECONCILIATION_SCHEDULE=0 * * * *
PORT=3000
MOCK_HCM_PORT=3001
DB_PATH=time-off.sqlite
```

## Run the Service

```bash
# development
npm run start:dev

# production build
npm run build
npm run start:prod
```

Health check endpoint:

```http
GET /health
```

Expected response:

```json
{ "status": "ok" }
```

## Database and Migrations

Run pending migrations:

```bash
npm run migration:run
```

Revert last migration:

```bash
npm run migration:revert
```

Generate a new migration:

```bash
npm run migration:generate
```

## Testing

Run all tests:

```bash
npm test
```

Run unit tests only:

```bash
npm run test:unit
```

Run integration tests only:

```bash
npm run test:integration
```

Run concurrent/race-condition tests only:

```bash
npm run test:concurrent
```

Run e2e tests:

```bash
npm run test:e2e
```

Run coverage:

```bash
npm run test:cov
```

## Notes

- `HcmClientService` sends the service token as `Authorization: Bearer <HCM_AUTH_TOKEN>`.
- If `HCM_AUTH_TOKEN` is missing, local/mock scenarios may still run, but real environments should always provide a valid token.
- Reconciliation uses `CRON_RECONCILIATION_SCHEDULE` and is initialized on application startup.
