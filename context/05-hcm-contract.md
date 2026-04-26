# 05 — HCM integration contract

## Critical rule

Only `HcmClientService` interacts with HCM.
No other module imports or calls HCM directly.

---

## GET /hcm/balance — Real-time balance query

### Request
```
GET /hcm/balance?employeeId=EMP001&locationId=MX&leaveType=VACATION
Authorization: Bearer {HCM_AUTH_TOKEN}
X-Client-Id: readyon-timeoff-service
```

### Response 200
```json
{
  "employeeId": "EMP001",
  "locationId": "MX",
  "leaveType": "VACATION",
  "availableDays": 8.5,
  "totalAssigned": 15,
  "usedDays": 6.5,
  "asOf": "2026-04-25T10:00:00Z"
}
```

### Errors
| Code | Description |
|---|---|
| 400 | Missing or invalid parameter |
| 401 | Invalid or expired token |
| 404 | Combination not found in HCM |
| 503 | HCM unavailable |

### Timeout behavior
- Timeout: `HCM_TIMEOUT_MS` (default 3000ms)
- If it fails: throw `HcmTimeoutException`
- Caller (`balance.service`) catches and returns local data with `stale: true`

---

## POST /hcm/time-off — Register approved request

### Request
```json
{
  "employeeId": "EMP001",
  "locationId": "MX",
  "leaveType": "VACATION",
  "requestedDays": 2,
  "startDate": "2026-05-01",
  "endDate": "2026-05-02",
  "idempotencyKey": "req-abc-12345",
  "requestedBy": "MGR001"
}
```

### Response 201 — new
```json
{
  "hcmRequestId": "HCM-9981",
  "status": "APPROVED",
  "remainingDays": 6.5,
  "processedAt": "2026-04-25T10:05:00Z"
}
```

### Response 200 — idempotent (already processed)
```json
{
  "hcmRequestId": "HCM-9981",
  "status": "APPROVED",
  "idempotent": true,
  "processedAt": "2026-04-25T10:05:00Z"
}
```

### Errors
| Code | Description | Action in microservice |
|---|---|---|
| 400 | Invalid dimensions | Mark `FAILED_SYNC`, save error |
| 409 | Overlapping request | Mark `FAILED_SYNC`, save error |
| 422 | Insufficient balance | Mark `REJECTED`, release `pending_days` |
| 503 | HCM unavailable | Keep `PENDING`, retry later |

### Error 422 body
```json
{
  "error": "INSUFFICIENT_BALANCE",
  "availableDays": 1.5
}
```

### Retry policy
- Maximum `HCM_MAX_RETRIES` attempts (default 3)
- Exponential backoff: 1s -> 3s -> 9s
- Always use the same `idempotencyKey`
- If all retries fail -> `FAILED_SYNC` + `audit_event`

---

## POST /time-off/sync/batch — Payload sent by HCM

### Request (HCM -> microservice)
```json
{
  "batchId": "batch-2026-04-25-001",
  "generatedAt": "2026-04-25T00:00:00Z",
  "records": [
    {
      "employeeId": "EMP001",
      "locationId": "MX",
      "leaveType": "VACATION",
      "availableDays": 10,
      "totalAssigned": 15,
      "usedDays": 5
    }
  ]
}
```

### Control fields
- `batchId`: idempotency — if already processed with `SUCCESS`, return 200 without reprocessing
- `generatedAt`: if older than latest successful batch, discard with warning log

### Microservice response to HCM
```json
{
  "batchId": "batch-2026-04-25-001",
  "status": "SUCCESS",
  "recordsReceived": 150,
  "recordsUpdated": 120,
  "recordsSkipped": 28,
  "recordsFailed": 2,
  "failedRecords": [
    { "employeeId": "EMP099", "reason": "location_not_found" }
  ],
  "processedAt": "2026-04-25T00:01:42Z"
}
```

---

## POST /time-off/sync/webhook — Individual HCM event

### Request (HCM -> microservice)
```json
{
  "eventId": "evt-hcm-7721",
  "eventType": "BALANCE_UPDATED",
  "occurredAt": "2026-04-25T09:00:00Z",
  "employeeId": "EMP001",
  "locationId": "MX",
  "leaveType": "VACATION",
  "newAvailableDays": 12,
  "reason": "ANNIVERSARY_BONUS"
}
```

### Supported event types
| eventType | Description |
|---|---|
| `BALANCE_UPDATED` | Generic balance change |
| `ANNIVERSARY_BONUS` | Work anniversary bonus |
| `YEARLY_RESET` | Yearly reset |
| `MANUAL_ADJUSTMENT` | Manual HR adjustment |

### Authentication
Required header:
```
X-HCM-Signature: {hmac_sha256_of_body}
```

Validation:
```typescript
const expectedSig = crypto
  .createHmac('sha256', HCM_WEBHOOK_SECRET)
  .update(rawBody)
  .digest('hex');
return crypto.timingSafeEqual(
  Buffer.from(signature),
  Buffer.from(expectedSig)
);
```

### Idempotency
If `eventId` already exists in `audit_event` -> return 200 without reprocessing.

### Response
```json
{ "eventId": "evt-hcm-7721", "status": "PROCESSED" }
```