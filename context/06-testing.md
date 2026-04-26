# 06 — Test plan

## Configuration

- Framework: Jest + Supertest
- DB in integration tests: in-memory SQLite (`:memory:`)
- Mock HCM server: real NestJS server on `MOCK_HCM_PORT` (3001)
- Coverage report: HTML in `/coverage`

## Minimum coverage

| Metric | Minimum |
|---|---|
| Statements | ≥ 85% |
| Branches | ≥ 80% |
| Functions | ≥ 90% |

---

## Unit tests — test/unit/

Mock TypeORM and HcmClientService with `jest.fn()`.

### balance.service.spec.ts
| Case |
|---|
| `calculateAvailable` returns `hcm_available_days - pending_days` |
| `calculateAvailable` returns 0 if result is negative |
| `isStale` returns `true` if `hcm_last_synced_at` exceeds `STALE_THRESHOLD_MINUTES` |
| `isStale` returns `false` if inside threshold |

### requests.service.spec.ts
| Case |
|---|
| `validateDates` throws if `endDate < startDate` |
| `validateDates` throws if `requestedDays <= 0` |
| `canTransition(PENDING, APPROVED)` returns true |
| `canTransition(PENDING, REJECTED)` returns true |
| `canTransition(PENDING, CANCELLED)` returns true |
| `canTransition(APPROVED, PENDING)` returns false |
| `canTransition(REJECTED, APPROVED)` returns false |
| `canTransition(CANCELLED, PENDING)` returns false |
| `canTransition(FAILED_SYNC, APPROVED)` returns false |

### sync.service.spec.ts
| Case |
|---|
| `shouldDiscardBatch` returns true if `generatedAt` is older than latest successful batch |
| `shouldDiscardBatch` returns false if `generatedAt` is newer |
| `shouldDiscardBatch` returns false if there are no previous batches |

### hcm-client.service.spec.ts
| Case |
|---|
| `verifyWebhookSignature` returns true with valid signature |
| `verifyWebhookSignature` returns false with invalid signature |
| `getBalance` throws `HcmTimeoutException` when Axios times out |
| `submitRequest` retries 3 times with backoff before throwing |

---

## Integration tests — test/integration/

Use in-memory SQLite. Boot a full NestJS app with `Test.createTestingModule()`.
Mock HcmClientService with `jest.fn()` (not the real server).
Clean DB in `beforeEach`.

### requests.integration.spec.ts
| Case |
|---|
| POST /requests creates request and reserves `pending_days` |
| POST /requests returns 422 if `available_days < requestedDays` |
| POST /requests returns 409 with original `requestId` when `idempotencyKey` is duplicated |
| PATCH /requests/:id/status APPROVED: releases `pending_days`, increments `used_days` (in HCM), status = APPROVED |
| PATCH /requests/:id/status REJECTED: releases `pending_days`, status = REJECTED |
| PATCH /requests/:id/status APPROVED with HCM 422: status = REJECTED, `pending_days` released |
| DELETE /requests/:id: releases `pending_days`, status = CANCELLED |
| DELETE /requests/:id in APPROVED status: returns 400 |
| PATCH /requests/:id/status on APPROVED: returns 400 |

### balance.integration.spec.ts
| Case |
|---|
| GET /balances returns local data when not stale |
| GET /balances returns `stale: true` and local data when HCM fails |
| GET /balances calls HCM and updates local data when stale |
| GET /balances returns 404 if local balance does not exist |

### sync.integration.spec.ts
| Case |
|---|
| POST /sync/batch performs upsert and logs `sync_log` with correct metrics |
| POST /sync/batch returns 200 without reprocessing if `batchId` already exists with SUCCESS |
| POST /sync/batch discards when `generatedAt` is older than latest successful batch |
| POST /sync/batch ignores invalid records and reports them in `failedRecords` |
| POST /sync/webhook updates balance and logs snapshot |
| POST /sync/webhook returns 401 for invalid HMAC signature |
| POST /sync/webhook returns 200 without reprocessing for duplicate `eventId` |

---

## Mock HCM tests — test/mock-hcm/

Use real mock server on port 3001. Controlled via `X-Mock-Scenario` header.

### hcm-resilience.spec.ts
| Case | Scenario header |
|---|---|
| HCM timeout on `getBalance` -> local response with `stale: true` | `timeout` |
| HCM 503 on approval -> request stays `PENDING`, returns 503 | `server_error` |
| HCM 422 on approval -> request becomes `REJECTED`, `pending_days` released | `insufficient_balance` |
| HCM 400 on approval -> request marked `FAILED_SYNC`, error logged in `audit_event` | `invalid_dimensions` |
| Retry succeeds on 2nd attempt after 503 -> request `APPROVED` | (mock tracks attempts) |
| 3 failed retries -> request `FAILED_SYNC`, `audit_event` recorded | `server_error` |
| HCM returns idempotent 200 -> no double balance deduction | `idempotent` |
| HCM balance changed between creation and approval -> approval rejected | `insufficient_balance` |

---

## Concurrency tests — test/concurrent/

Use `Promise.all()` to trigger concurrent requests.
Verify final DB state, not only HTTP status.

### race-conditions.spec.ts
| Case | Verification |
|---|---|
| 2 simultaneous requests with balance enough for 1 -> exactly 1 PENDING, 1 with 422 | DB: `pending_days` never exceeds `hcm_available_days` |
| Optimistic lock: 2 concurrent updates on same balance -> 1 success, 1 with 409 | DB: `version` incremented exactly once |
| Batch sync during active approval -> `pending_days` are not corrupted | DB: final balance is consistent |
| Webhook arrives during request creation -> final balance is correct | DB: `pending_days` + `hcm_available_days` remain consistent |
| 10 simultaneous requests for same employee with balance for 3 -> exactly 3 PENDING, 7 with 422 | DB: `pending_days` equals days reserved by the 3 accepted |

---

## Mock HCM server — test/mock-hcm/

### Endpoints to implement
```
GET  /hcm/balance     — controlled by `X-Mock-Scenario`
POST /hcm/time-off    — controlled by `X-Mock-Scenario`
```

### Scenarios by `X-Mock-Scenario` header

**GET /hcm/balance:**
| Scenario | Behavior |
|---|---|
| `success` (default) | 200 with valid balance |
| `not_found` | 404 |
| `timeout` | Waits 5000ms (microservice timeout is 3000ms) |
| `server_error` | 503 |

**POST /hcm/time-off:**
| Scenario | Behavior |
|---|---|
| `success` (default) | 201 with generated `hcmRequestId` |
| `insufficient_balance` | 422 with `availableDays: 1.5` |
| `invalid_dimensions` | 400 |
| `server_error` | 503 |
| `idempotent` | 200 with `idempotent: true` |

### Required helpers in `mock-hcm.helpers.ts`
```typescript
startMockHcmServer(port: number): Promise<INestApplication>
stopMockHcmServer(app: INestApplication): Promise<void>
setScenario(scenario: string): void   // change active scenario
resetMockState(): void                // clear state between tests
```

### Usage in tests
```typescript
beforeAll(async () => {
  mockServer = await startMockHcmServer(3001);
});
afterAll(async () => {
  await stopMockHcmServer(mockServer);
});
beforeEach(() => {
  resetMockState();
});
it('returns stale on timeout', async () => {
  setScenario('timeout');
  const res = await request(app.getHttpServer())
    .get('/time-off/balances/EMP001?locationId=MX&leaveType=VACATION');
  expect(res.status).toBe(200);
  expect(res.body.stale).toBe(true);
});
```