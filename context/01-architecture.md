# 01 — Project architecture and structure

## Architecture type

Layered by domain module. Each module internally groups Controller -> Service -> Entity.

---

## System modules

| Module | Responsibility |
|---|---|
| BalanceModule | Balance query and caching |
| RequestsModule | Request lifecycle |
| SyncModule | Batch, webhook, and reconciliation cron |
| HcmClientModule | Single contact point with external HCM |
| AuditModule | Domain event logging |

---

## Required folder structure

```
src/
├── balance/
│   ├── balance.module.ts
│   ├── balance.controller.ts
│   ├── balance.service.ts
│   └── entities/
│       └── employee-balance.entity.ts
├── requests/
│   ├── requests.module.ts
│   ├── requests.controller.ts
│   ├── requests.service.ts
│   └── entities/
│       └── time-off-request.entity.ts
├── sync/
│   ├── sync.module.ts
│   ├── sync.controller.ts
│   ├── sync.service.ts
│   ├── cron.service.ts
│   └── entities/
│       ├── sync-log.entity.ts
│       └── balance-snapshot-log.entity.ts
├── hcm-client/
│   ├── hcm-client.module.ts
│   └── hcm-client.service.ts
├── audit/
│   ├── audit.module.ts
│   ├── audit.service.ts
│   └── entities/
│       └── audit-event.entity.ts
├── common/
│   ├── enums/
│   │   ├── request-status.enum.ts
│   │   └── leave-type.enum.ts
│   └── filters/
│       └── http-exception.filter.ts
└── app.module.ts

test/
├── unit/
├── integration/
├── mock-hcm/
│   ├── mock-hcm.module.ts
│   ├── mock-hcm.controller.ts
│   ├── mock-hcm.service.ts
│   └── mock-hcm.helpers.ts
└── concurrent/
```

---

## Environment variables

All handled with `@nestjs/config`. Define in `config/configuration.ts` and `.env.example`.

| Variable | Description | Default |
|---|---|---|
| `HCM_BASE_URL` | HCM base URL | required |
| `HCM_AUTH_TOKEN` | Bearer token | required |
| `HCM_WEBHOOK_SECRET` | Shared HMAC secret | required |
| `HCM_TIMEOUT_MS` | HCM call timeout | `3000` |
| `HCM_MAX_RETRIES` | Maximum retries | `3` |
| `STALE_THRESHOLD_MINUTES` | Minutes before balance becomes stale | `60` |
| `CRON_RECONCILIATION_SCHEDULE` | Cron expression | `0 * * * *` |
| `PORT` | Service port | `3000` |
| `MOCK_HCM_PORT` | Mock server port | `3001` |

---

## HcmClientService responsibility

Single contact point with HCM. No other module calls HCM directly.

Methods it must expose:

```typescript
getBalance(employeeId: string, locationId: string, leaveType: string): Promise<HcmBalanceDto>
submitRequest(payload: HcmRequestDto, idempotencyKey: string): Promise<HcmResponseDto>
verifyWebhookSignature(body: string, signature: string): boolean
```

---

## What this microservice does NOT do

- Does not render UI
- Does not manage end-user sessions
- Does not own employee master data
- Does not approve without revalidation against HCM
- Does not write to HCM outside `HcmClientService`