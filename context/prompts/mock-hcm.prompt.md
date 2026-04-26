# Phase 4 — Standalone Mock HCM server

## Context to read before starting
- `.cursorrules`
- `context/05-hcm-contract.md`
- `context/06-testing.md` — "Mock HCM server" section

Phases 1, 2, and 3 are complete.

---

## Task

Refine and complete the HCM mock server so it works as a deployable standalone HTTP server, with in-memory state and basic logic that simulates real HCM behavior.

---

## Deliverables checklist

### 1. `mock-hcm.service.ts`
- [ ] In-memory state: map of processed requests by `idempotencyKey`
- [ ] Attempt counter by `idempotencyKey` (to simulate successful retry on 2nd attempt)
- [ ] Method `resetState()` — clears all state
- [ ] Method `setScenario(scenario)` — changes active scenario
- [ ] Method `getScenario()` — returns current scenario
- [ ] Scenario `success_on_retry_2`: fails on first attempt, returns 201 on second

### 2. mock-hcm.controller.ts

`GET /hcm/balance`:
| X-Mock-Scenario | Behavior |
|---|---|
| `success` (default) | 200 with hardcoded balance: `availableDays: 10`, `totalAssigned: 15` |
| `not_found` | 404 |
| `timeout` | `await sleep(5000)` — forces microservice timeout |
| `server_error` | 503 |

`POST /hcm/time-off`:
| X-Mock-Scenario | Behavior |
|---|---|
| `success` (default) | 201 with generated `hcmRequestId: uuid()` |
| `insufficient_balance` | 422 with `{ error: "INSUFFICIENT_BALANCE", availableDays: 1.5 }` |
| `invalid_dimensions` | 400 |
| `server_error` | 503 |
| `idempotent` | If `idempotencyKey` exists: 200 with `idempotent: true`. Otherwise: 201 |
| `success_on_retry_2` | First attempt: 503. Second attempt with same key: 201 |

`POST /mock/control` (internal control endpoint):
- Body: `{ scenario: string }` — changes active scenario
- Body: `{ action: "reset" }` — clears state

### 3. mock-hcm.helpers.ts

```typescript
export async function startMockHcmServer(port: number): Promise<INestApplication>
export async function stopMockHcmServer(app: INestApplication): Promise<void>
export async function setScenario(port: number, scenario: string): Promise<void>
export async function resetMockState(port: number): Promise<void>
```

Helpers use HTTP to interact with the `/mock/control` endpoint.

### 4. Scripts in `package.json`
- [ ] `"mock-hcm:start"` — starts mock server on `MOCK_HCM_PORT` for manual development
- [ ] `"test:mock"` — runs only `test/mock-hcm/hcm-resilience.spec.ts`

### 5. README in `test/mock-hcm/README.md`
Document:
- How to start mock server manually
- Available scenarios table
- How to use the control endpoint
- Example usage in tests

---

## When finished

1. Start mock server manually with `npm run mock-hcm:start`
2. Make a manual request: `curl http://localhost:3001/hcm/balance?employeeId=EMP001&locationId=MX&leaveType=VACATION`
3. Confirm it responds correctly
4. Run `npm run test:mock` and confirm all tests pass