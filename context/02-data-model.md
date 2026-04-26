# 02 — Data model

## General rule

HCM is the source of truth for balances.
SQLite is the local operational cache for fast reads.

---

## Available balance formula

```
available_days = hcm_available_days - pending_days
```

`available_days` is computed at runtime, not stored in the DB.

---

## employee_balance

A single active row per `(employee_id, location_id, leave_type)` combination.

| Field | Type | Notes |
|---|---|---|
| id | uuid | Generated PK |
| employee_id | varchar | IDX |
| location_id | varchar | IDX |
| leave_type | varchar | `VACATION`, `SICK`, `PERSONAL` |
| hcm_available_days | decimal(6,2) | Balance reported by HCM |
| pending_days | decimal(6,2) | Days in `PENDING` requests |
| hcm_last_synced_at | datetime | Last sync timestamp with HCM |
| version | integer | Optimistic locking — increment on every `UPDATE` |
| created_at | datetime | |
| updated_at | datetime | |

**Unique constraint:** `(employee_id, location_id, leave_type)`

---

## time_off_request

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| employee_id | varchar | IDX |
| location_id | varchar | |
| leave_type | varchar | |
| requested_days | decimal(6,2) | |
| start_date | date | |
| end_date | date | |
| status | enum | Ver context/03-business-rules.md |
| manager_id | varchar | Who approves/rejects |
| manager_notes | text | Optional |
| idempotency_key | varchar | UNIQUE — avoids duplicates on retries |
| hcm_request_id | varchar | ID returned by HCM on approval |
| hcm_response_code | varchar | HCM response code |
| hcm_error_message | text | HCM error message if present |
| retry_count | integer | Default 0 |
| created_at | datetime | |
| updated_at | datetime | |

**Indexes:** `(employee_id, status)`, `(manager_id, status)`, `idempotency_key UNIQUE`

---

## balance_snapshot_log

Append-only. Only `INSERT`, never `UPDATE` or `DELETE`.

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| employee_id | varchar | |
| location_id | varchar | |
| leave_type | varchar | |
| hcm_value | decimal(6,2) | Value reported by HCM |
| local_value | decimal(6,2) | Local value at snapshot time |
| delta | decimal(6,2) | hcm_value - local_value |
| source | varchar | `HCM` or `LOCAL` |
| reason | varchar | `batch_sync`, `webhook`, `reconciliation`, `before_request` |
| created_at | datetime | |

---

## sync_log

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| batch_id | varchar | To identify batch idempotently |
| sync_type | enum | `BATCH`, `REALTIME`, `CRON`, `WEBHOOK` |
| triggered_by | varchar | `webhook`, `cron`, `manual` |
| employee_id | varchar | Null for full-batch sync |
| location_id | varchar | Null for full-batch sync |
| generated_at | datetime | HCM timestamp — used to discard old batches |
| records_received | integer | |
| records_updated | integer | |
| records_skipped | integer | |
| records_failed | integer | |
| status | enum | `RUNNING`, `SUCCESS`, `PARTIAL_SUCCESS`, `FAILED` |
| error_details | text | JSON with errors if any |
| started_at | datetime | |
| completed_at | datetime | |
| duration_ms | integer | |

**Indexes:** `(status, started_at)`, `batch_id UNIQUE`

---

## audit_event

Append-only. Only `INSERT`, never `UPDATE` or `DELETE`.

| Field | Type | Notes |
|---|---|---|
| id | uuid | PK |
| entity_type | varchar | `balance`, `request`, `sync` |
| entity_id | uuid | Affected entity ID |
| event_type | varchar | See list below |
| metadata | text | JSON with additional context |
| created_at | datetime | |

**Event types:** `request_created`, `request_approved`, `request_rejected`, `request_cancelled`, `request_failed_sync`, `balance_updated`, `balance_stale_detected`, `retry_executed`, `sync_completed`, `webhook_received`

**Indexes:** `(entity_type, entity_id)`, `created_at`

---

## Relationships

```
employee_balance  ──< time_off_request       (1 balance, N requests)
employee_balance  ──< balance_snapshot_log   (1 balance, N snapshots)
audit_event       references `entity_id` from any entity
sync_log          ──< balance_snapshot_log   (1 sync, N snapshots)
```

---

## Migrations

**Migration001:** `employee_balance` + `time_off_request`  
**Migration002:** `balance_snapshot_log` + `sync_log` + `audit_event`  
**Migration003:** secondary indexes and additional constraints