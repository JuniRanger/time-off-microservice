# 03 — Business rules and statuses

## Request statuses

```
PENDING → APPROVED
PENDING → REJECTED
PENDING → CANCELLED
PENDING → FAILED_SYNC
PENDING → PENDING_HCM   (HCM unavailable, will be retried)
```

**Terminal statuses — cannot transition:** `APPROVED`, `REJECTED`, `CANCELLED`, `FAILED_SYNC`

---

## Flow: Create request (POST /time-off/requests)

1. Validate payload:
   - `requested_days > 0`
   - `end_date >= start_date`
   - `employee_id`, `location_id`, `leave_type` requeridos
   - `idempotency_key` requerido

2. Check idempotency:
   - If `idempotency_key` already exists -> return 409 with original `requestId` (not an error, expected behavior)

3. Open transaction

4. Fetch `employee_balance` with `SELECT FOR UPDATE` (optimistic locking via `version`)

5. Calculate balance:
   ```
   available = hcm_available_days - pending_days
   ```

6. If `available < requested_days` -> rollback -> 422 with current `availableDays` and `pendingDays`

7. If balance is sufficient:
   - Increment `pending_days` in `employee_balance`
   - Increment `version`
   - Insert `time_off_request` with status `PENDING`
   - Insert `audit_event` with `event_type: request_created`

8. Commit

9. Return 201 with `requestId` and `status: PENDING`

---

## Flow: Approval (PATCH /time-off/requests/:id/status -> APPROVED)

1. Verify request exists -> 404 otherwise
2. Verify request is `PENDING` -> 400 otherwise
3. Call `hcmClient.submitRequest()` with request `idempotency_key`
4. **If HCM returns 201/200 (success):**
   - Open transaction
   - Decrement `pending_days` in `employee_balance`
   - Increment `version`
   - Set status to `APPROVED`
   - Save `hcm_request_id`
   - Insert `audit_event` with `request_approved`
   - Commit
   - Return 200
5. **If HCM returns 422 (insufficient balance):**
   - Open transaction
   - Release `pending_days`
   - Set status to `REJECTED`
   - Save `hcm_error_message`
   - Insert `audit_event` with `request_rejected`
   - Commit
   - Return 422
6. **If HCM returns 503 or timeout:**
   - DO NOT change request status
   - Request stays `PENDING` (not `FAILED`)
   - Return 503 to caller
   - Retry handled later by cron job

---

## Flow: Rejection (PATCH /time-off/requests/:id/status -> REJECTED)

1. Verify it exists and is `PENDING`
2. Open transaction
3. Release `pending_days` in `employee_balance`
4. Increment `version`
5. Set status to `REJECTED`
6. Save `manager_id` and `manager_notes`
7. Insert `audit_event` with `request_rejected`
8. Commit
9. Return 200

---

## Flow: Cancellation (DELETE /time-off/requests/:id)

1. Verify it exists -> 404 otherwise
2. Verify it is `PENDING` -> 400 otherwise
3. Open transaction
4. Release `pending_days`
5. Increment `version`
6. Set status to `CANCELLED`
7. Insert `audit_event` with `request_cancelled`
8. Commit
9. Return 200

---

## Flow: Balance query (GET /time-off/balances/:employeeId)

1. Query local `employee_balance`
2. If missing -> 404
3. If present and `isStale()` is false -> return local data
4. If present and `isStale()` is true:
   - Call `hcmClient.getBalance()`
   - If successful: update `employee_balance`, return fresh data
   - If timeout/error: return local data + `stale: true`

---

## Flow: Batch sync (POST /time-off/sync/batch)

1. Validate `batchId`:
   - If it already exists in `sync_log` with `SUCCESS` -> 200 without reprocessing (idempotency)
2. Validate `generatedAt`:
   - If older than last successful sync `generated_at` -> discard, log warning, return 200
3. Create `sync_log` with `RUNNING` status
4. For each record:
   - Upsert into `employee_balance`
   - Insert `balance_snapshot_log`
   - Count as `records_updated` or `records_skipped`
   - If it fails: count in `records_failed`, continue to next record
5. Update `sync_log` with metrics and final status:
   - All good -> `SUCCESS`
   - Some failed -> `PARTIAL_SUCCESS`
   - All failed -> `FAILED`
6. Return 200 with metrics

**Critical rule:** batch sync never modifies `time_off_request`, only `employee_balance`.

---

## Flow: Webhook (POST /time-off/sync/webhook)

1. Validate HMAC-SHA256 signature of body against `X-HCM-Signature` -> 401 if invalid
2. Validate idempotency by `eventId` -> 200 without reprocessing if already exists
3. Upsert `employee_balance`
4. Insert `balance_snapshot_log`
5. Insert `audit_event` with `webhook_received`
6. Return 200 with `{ eventId, status: "PROCESSED" }`

---

## Flow: Reconciliation cron

Frequency: `CRON_RECONCILIATION_SCHEDULE` (default: every hour)

1. Fetch all `employee_balance` rows where `hcm_last_synced_at` exceeds `STALE_THRESHOLD_MINUTES`
2. For each stale record:
   - Call `hcmClient.getBalance()`
   - Compare against local value
   - If different: upsert + insert `balance_snapshot_log` + insert `audit_event` with `balance_stale_detected`
3. Create `sync_log` with type `CRON` and metrics

---

## HcmClientService retry policy

- Applies only to `submitRequest()`
- Max `HCM_MAX_RETRIES` attempts (default 3)
- Exponential backoff: 1s -> 3s -> 9s
- Always reuse the same `idempotencyKey`
- If all attempts fail:
  - Change request status to `FAILED_SYNC`
  - Increment `retry_count`
  - Insert `audit_event` with `request_failed_sync`

---

## Optimistic locking

The `version` field in `employee_balance` protects against concurrent writes.

```typescript
// On UPDATE:
await repo.update(
  { id: balance.id, version: balance.version },  // condition
  { pendingDays: newValue, version: balance.version + 1 }
);
// If affected rows === 0: another transaction won -> throw OptimisticLockException -> 409
```