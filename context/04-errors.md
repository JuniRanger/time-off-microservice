# 04 — HTTP error handling

## Mandatory standard format

All microservice errors must follow this exact format.
Implement via a global `HttpExceptionFilter` registered in `main.ts`.

```json
{
  "statusCode": 422,
  "error": "INSUFFICIENT_BALANCE",
  "message": "Employee does not have enough available days",
  "details": {
    "requestedDays": 5,
    "availableDays": 3,
    "pendingDays": 2
  },
  "timestamp": "2026-04-25T10:00:00Z",
  "path": "/time-off/requests"
}
```

---

## POST /time-off/requests

| Code | Error code | Condition |
|---|---|---|
| 201 | — | Request created. Returns `requestId` and `status: PENDING` |
| 400 | `INVALID_PAYLOAD` | Missing field, `requestedDays <= 0`, `endDate < startDate` |
| 409 | `DUPLICATE_REQUEST` | `idempotencyKey` already exists. Returns original `requestId` in `details` |
| 422 | `INSUFFICIENT_BALANCE` | Insufficient balance. Returns `availableDays` and `pendingDays` in `details` |
| 500 | `INTERNAL_ERROR` | Internal error. Transaction rolled back, no balance deduction |

---

## GET /time-off/requests/:id

| Code | Error code | Condition |
|---|---|---|
| 200 | — | Full request details |
| 404 | `REQUEST_NOT_FOUND` | Request not found for that ID |

---

## PATCH /time-off/requests/:id/status

| Code | Error code | Condition |
|---|---|---|
| 200 | — | Status updated successfully |
| 400 | `INVALID_TRANSITION` | Invalid transition (e.g., approving a `REJECTED`) |
| 404 | `REQUEST_NOT_FOUND` | Request not found |
| 409 | `OPTIMISTIC_LOCK_CONFLICT` | Version mismatch. Mensaje: "Balance was modified concurrently, please retry" |
| 422 | `HCM_REJECTED` | HCM rejected approval. Returns current `availableDays` in `details` |
| 503 | `HCM_UNAVAILABLE` | HCM unavailable. Request remains `PENDING`, not lost |

---

## DELETE /time-off/requests/:id

| Code | Error code | Condition |
|---|---|---|
| 200 | — | Cancelled. `pending_days` released |
| 400 | `INVALID_STATUS_FOR_CANCEL` | Request is not in `PENDING` |
| 404 | `REQUEST_NOT_FOUND` | Request not found |

---

## GET /time-off/balances/:employeeId

| Code | Error code | Condition |
|---|---|---|
| 200 | — | Local balance. Includes `stale: true` if outdated |
| 404 | `BALANCE_NOT_FOUND` | No balance exists for that `employeeId` + `locationId` |

200 response when stale:
```json
{
  "employeeId": "EMP001",
  "locationId": "MX",
  "leaveType": "VACATION",
  "availableDays": 8,
  "pendingDays": 2,
  "hcmAvailableDays": 10,
  "lastSyncedAt": "2026-01-10T10:30:00Z",
  "stale": true
}
```

---

## POST /time-off/sync/batch

| Code | Error code | Condition |
|---|---|---|
| 200 | — | Batch processed. Returns full metrics |
| 400 | `INVALID_BATCH_PAYLOAD` | Malformed payload or empty records |
| 409 | `DUPLICATE_BATCH` | `batchId` already processed successfully |
| 500 | `BATCH_PROCESSING_FAILED` | Critical failure. `sync_log` remains `FAILED` |

---

## POST /time-off/sync/webhook

| Code | Error code | Condition |
|---|---|---|
| 200 | — | Event processed or already processed (idempotent) |
| 400 | `INVALID_WEBHOOK_PAYLOAD` | Malformed payload or unknown `eventType` |
| 401 | `INVALID_WEBHOOK_SIGNATURE` | Invalid or missing HMAC signature |