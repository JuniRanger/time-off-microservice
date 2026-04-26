# Phase 2 — Services and controllers

## Context to read before starting
- `.cursorrules`
- `context/01-architecture.md`
- `context/03-business-rules.md`
- `context/04-errors.md`
- `context/05-hcm-contract.md`

Phase 1 is complete. Entities, enums, filters, and base modules already exist.

---

## Task

Implement all business logic, services, and controllers in this exact order.

---

## Implementation order

### 1. HcmClientModule
File: `src/hcm-client/hcm-client.service.ts`

Implement the three methods from `context/01-architecture.md`:
- `getBalance()` — with `HCM_TIMEOUT_MS` timeout, throw `HcmTimeoutException` on failure
- `submitRequest()` — with retry policy from `context/05-hcm-contract.md`
- `verifyWebhookSignature()` — HMAC-SHA256 using `crypto.timingSafeEqual`

Create `HcmTimeoutException` and `HcmUnavailableException` as custom exceptions.

---

### 2. AuditModule
File: `src/audit/audit.service.ts`

Single method:
```typescript
log(entityType: string, entityId: string, eventType: string, metadata?: object): Promise<void>
```
Only inserts into `audit_event`. Never fail silently — if it fails, log the error.

---

### 3. BalanceModule
Files: `balance.service.ts`, `balance.controller.ts`

`balance.service.ts`:
- `getBalance(employeeId, locationId, leaveType)` — full flow from `context/03-business-rules.md` section "Balance query"
- `calculateAvailable(balance)` — returns `hcm_available_days - pending_days`, minimum 0
- `isStale(balance)` — compares `hcm_last_synced_at` against `STALE_THRESHOLD_MINUTES`

`balance.controller.ts`:
- `GET /time-off/balances/:employeeId` with query params `locationId` and `leaveType`
- DTO with class-validator for query params

---

### 4. RequestsModule
Files: `requests.service.ts`, `requests.controller.ts`

`requests.service.ts` — implement exact flows from `context/03-business-rules.md`:
- `create(dto)` — full create flow with transaction and optimistic locking
- `findOne(id)` — simple lookup
- `updateStatus(id, dto)` — approval and rejection flow
- `cancel(id)` — cancellation flow
- `canTransition(from, to)` — validate transitions based on statuses in `context/03-business-rules.md`

`requests.controller.ts`:
- `POST /time-off/requests`
- `GET /time-off/requests/:id`
- `PATCH /time-off/requests/:id/status`
- `DELETE /time-off/requests/:id`

DTOs with class-validator for all endpoints.

---

### 5. SyncModule
Files: `sync.service.ts`, `sync.controller.ts`, `cron.service.ts`

`sync.service.ts`:
- `processBatch(dto)` — full flow from `context/03-business-rules.md` section "Batch sync"
- `processWebhook(body, signature)` — validate signature before any other operation
- `processRealtimeSync(employeeId, locationId, leaveType)` — individual sync

`cron.service.ts`:
- `@Cron(CRON_RECONCILIATION_SCHEDULE)` — reconciliation flow from `context/03-business-rules.md`

`sync.controller.ts`:
- `POST /time-off/sync/batch`
- `POST /time-off/sync/webhook` — pass `rawBody` for HMAC validation
- `POST /time-off/sync/real-time`

---

## Critical rules during implementation

- If HCM returns 503 during approval -> request remains `PENDING`, NOT `FAILED_SYNC`
- Every write to `employee_balance` must be inside a transaction
- After each `UPDATE` to `employee_balance`, verify `affected rows > 0` (optimistic lock)
- If `affected rows === 0` -> throw `OptimisticLockConflictException` -> 409
- For webhook: use `@RawBody()` or an interceptor to access raw body before parsing

---

## When finished

Confirm the list of created or modified files.
Do not continue to Phase 3 until this phase is complete.