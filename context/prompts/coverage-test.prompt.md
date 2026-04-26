# Task: Improve Test Coverage and Fix Open Handle Leaks

Analyze this NestJS + TypeORM project and make the necessary changes to improve test quality and pass coverage thresholds.

## Current situation

- All tests are passing.
- Global branch coverage is failing:

```txt
Jest: "global" coverage threshold for branches (80%) not met: 77.24%

	•	Main file with uncovered branches:

src/requests/requests.service.ts

	•	This warning also appears:

A worker process has failed to exit gracefully and has been force exited.
This is likely caused by tests leaking due to improper teardown.


⸻

Goals

1. Raise branch coverage above 80%

Focus especially on:

src/requests/requests.service.ts

Create or improve tests to cover missing business branches such as:

create()
	•	duplicate idempotencyKey
	•	balance not found
	•	insufficient balance
	•	optimistic lock conflict
	•	invalid dates
	•	requestedDays <= 0

updateStatus()
	•	invalid transition
	•	approval flow
	•	rejection flow
	•	unsupported target status

cancel()
	•	successful cancellation
	•	cancel request not in PENDING
	•	balance not found
	•	optimistic lock conflict

approveRequest()
	•	success with HCM
	•	HCM timeout
	•	HCM unavailable
	•	HCM 422 response
	•	unexpected server/Axios error

rejectRequest()
	•	keep previous managerId when incoming value is undefined
	•	update managerNotes when provided

⸻

2. Fix Jest open handle warning

Investigate which resources remain open after running tests:

A worker process has failed to exit gracefully

Review and fix:
	•	app.close()
	•	server.close()
	•	DataSource.destroy()
	•	timers / intervals
	•	cron jobs
	•	open HTTP connections
	•	external server mocks

Ensure proper usage of:

afterAll(async () => {})
afterEach(async () => {})


⸻

3. Maintain good practices
	•	Do not break existing tests.
	•	Keep current project style.
	•	Use clean, clear mocks.
	•	Avoid unnecessary duplication.
	•	Prioritize meaningful business tests, not empty tests only for coverage.

⸻

4. Expected result

Al finalizar:

npm run test:cov

Must achieve:
	•	All tests passing
	•	Branch coverage >= 80%
	•	No open handle warnings

⸻

5. Delivery

Show me:
	1.	Which files you modified
	2.	Which new tests you added
	3.	Which teardown bug you found
	4.	Final achieved coverage
	5.	Optional recommendations for further improvement

