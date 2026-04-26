import request from 'supertest';
import { LeaveType } from '../../src/common/enums/leave-type.enum';
import { RequestStatus } from '../../src/common/enums/request-status.enum';
import {
  clearDatabase,
  closeTestApp,
  createTestApp,
  TestContext,
} from '../helpers/create-test-app';

describe('Race conditions', () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await clearDatabase(context);
    await context.repositories.balance.save({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
      hcmAvailableDays: '3.00',
      pendingDays: '0.00',
      hcmLastSyncedAt: new Date(),
      version: 1,
    });
  });

  afterAll(async () => {
    await closeTestApp(context);
  });

  it('2 simultaneous requests with balance for 1 leave exactly one pending', async () => {
    const payload = {
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
      requestedDays: 3,
      startDate: '2026-06-01',
      endDate: '2026-06-03',
    };

    const [a, b] = await Promise.all([
      request(context.app.getHttpServer())
        .post('/time-off/requests')
        .send({ ...payload, idempotencyKey: 'race-1' }),
      request(context.app.getHttpServer())
        .post('/time-off/requests')
        .send({ ...payload, idempotencyKey: 'race-2' }),
    ]);

    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([201, 422]);
    const pending = await context.repositories.requests.countBy({
      status: RequestStatus.PENDING,
    });
    expect(pending).toBe(1);
    const balance = await context.repositories.balance.findOneByOrFail({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
    });
    expect(Number(balance.pendingDays)).toBeLessThanOrEqual(
      Number(balance.hcmAvailableDays),
    );
  });

  it('optimistic lock with two updates yields one success and one conflict/validation', async () => {
    context.hcmMock.submitRequest.mockResolvedValue({
      hcmRequestId: 'HCM-1',
      status: 'APPROVED',
      processedAt: new Date().toISOString(),
    });

    const create = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 1,
        startDate: '2026-06-01',
        endDate: '2026-06-01',
        idempotencyKey: 'ol-1',
      });

    const [x, y] = await Promise.all([
      request(context.app.getHttpServer())
        .patch(`/time-off/requests/${create.body.requestId}/status`)
        .send({ status: RequestStatus.APPROVED }),
      request(context.app.getHttpServer())
        .patch(`/time-off/requests/${create.body.requestId}/status`)
        .send({ status: RequestStatus.APPROVED }),
    ]);
    expect([x.status, y.status].includes(200)).toBe(true);
    expect([x.status, y.status].some((s) => s === 400 || s === 409)).toBe(true);
  });

  it('10 simultaneous requests with balance for 3 results in exactly 3 PENDING', async () => {
    const requests = Array.from({ length: 10 }).map((_, i) =>
      request(context.app.getHttpServer())
        .post('/time-off/requests')
        .send({
          employeeId: 'EMP001',
          locationId: 'MX',
          leaveType: LeaveType.VACATION,
          requestedDays: 1,
          startDate: '2026-06-01',
          endDate: '2026-06-01',
          idempotencyKey: `ten-${i}`,
        }),
    );
    const responses = await Promise.allSettled(requests);
    const fulfilled = responses
      .filter((result) => result.status === 'fulfilled')
      .map((result) => (result as PromiseFulfilledResult<{ status: number }>).value);
    const pendingCreated = fulfilled.filter((r) => r.status === 201).length;
    const insufficient =
      fulfilled.filter((r) => r.status === 422).length +
      responses.filter((r) => r.status === 'rejected').length;

    expect(pendingCreated).toBe(3);
    expect(insufficient).toBe(7);
    const pending = await context.repositories.requests.countBy({
      status: RequestStatus.PENDING,
    });
    expect(pending).toBe(3);
    const balance = await context.repositories.balance.findOneByOrFail({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
    });
    expect(Number(balance.pendingDays)).toBe(3);
  });
});
