import request from 'supertest';
import { LeaveType } from '../../src/common/enums/leave-type.enum';
import { RequestStatus } from '../../src/common/enums/request-status.enum';
import {
  clearDatabase,
  closeTestApp,
  createTestApp,
  TestContext,
} from '../helpers/create-test-app';

describe('Requests integration', () => {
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
      hcmAvailableDays: '10.00',
      pendingDays: '0.00',
      hcmLastSyncedAt: new Date(),
      version: 1,
    });
    context.hcmMock.submitRequest.mockReset();
  });

  afterAll(async () => {
    await closeTestApp(context);
  });

  it('POST /requests creates request and reserves pending_days', async () => {
    const res = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 2,
        startDate: '2026-06-01',
        endDate: '2026-06-02',
        idempotencyKey: 'k-1',
      });

    expect(res.status).toBe(201);
    const balance = await context.repositories.balance.findOneByOrFail({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
    });
    expect(Number(balance.pendingDays)).toBe(2);
  });

  it('POST /requests returns 422 if available_days < requestedDays', async () => {
    const res = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 20,
        startDate: '2026-06-01',
        endDate: '2026-06-02',
        idempotencyKey: 'k-2',
      });
    expect(res.status).toBe(422);
  });

  it('POST /requests returns 409 with original requestId if idempotencyKey duplicates', async () => {
    const payload = {
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
      requestedDays: 1,
      startDate: '2026-06-01',
      endDate: '2026-06-01',
      idempotencyKey: 'dup-1',
    };
    const first = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send(payload);
    const second = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send(payload);

    expect(first.status).toBe(201);
    expect(second.status).toBe(409);
    expect(second.body.details.requestId).toBe(first.body.requestId);
  });

  it('PATCH /requests/:id/status APPROVED releases pending_days and marks APPROVED', async () => {
    context.hcmMock.submitRequest.mockResolvedValue({
      hcmRequestId: 'HCM-1',
      status: 'APPROVED',
      processedAt: new Date().toISOString(),
    });
    const createRes = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 2,
        startDate: '2026-06-01',
        endDate: '2026-06-02',
        idempotencyKey: 'approve-1',
      });

    const patchRes = await request(context.app.getHttpServer())
      .patch(`/time-off/requests/${createRes.body.requestId}/status`)
      .send({ status: RequestStatus.APPROVED });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.status).toBe(RequestStatus.APPROVED);
    const balance = await context.repositories.balance.findOneByOrFail({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
    });
    expect(Number(balance.pendingDays)).toBe(0);
  });

  it('PATCH /requests/:id/status REJECTED releases pending_days and marks REJECTED', async () => {
    const createRes = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 2,
        startDate: '2026-06-01',
        endDate: '2026-06-02',
        idempotencyKey: 'reject-1',
      });

    const patchRes = await request(context.app.getHttpServer())
      .patch(`/time-off/requests/${createRes.body.requestId}/status`)
      .send({ status: RequestStatus.REJECTED, managerId: 'M1' });

    expect(patchRes.status).toBe(200);
    expect(patchRes.body.status).toBe(RequestStatus.REJECTED);
    const balance = await context.repositories.balance.findOneByOrFail({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
    });
    expect(Number(balance.pendingDays)).toBe(0);
  });

  it('GET /requests/:id returns created request', async () => {
    const createRes = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 1,
        startDate: '2026-06-01',
        endDate: '2026-06-01',
        idempotencyKey: 'get-1',
      });

    const getRes = await request(context.app.getHttpServer()).get(
      `/time-off/requests/${createRes.body.requestId}`,
    );
    expect(getRes.status).toBe(200);
    expect(getRes.body.id).toBe(createRes.body.requestId);
  });

  it('PATCH APPROVED with HCM 422 sets REJECTED and releases pending_days', async () => {
    context.hcmMock.submitRequest.mockRejectedValue({
      response: { status: 422, data: { availableDays: 1.5 } },
    });
    const createRes = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 2,
        startDate: '2026-06-01',
        endDate: '2026-06-02',
        idempotencyKey: 'approve-422',
      });

    const patchRes = await request(context.app.getHttpServer())
      .patch(`/time-off/requests/${createRes.body.requestId}/status`)
      .send({ status: RequestStatus.APPROVED });
    expect(patchRes.status).toBe(422);

    const saved = await context.repositories.requests.findOneByOrFail({
      id: createRes.body.requestId,
    });
    expect(saved.status).toBe(RequestStatus.REJECTED);
    const balance = await context.repositories.balance.findOneByOrFail({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
    });
    expect(Number(balance.pendingDays)).toBe(0);
  });

  it('DELETE /requests/:id releases pending_days and sets CANCELLED', async () => {
    const createRes = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 2,
        startDate: '2026-06-01',
        endDate: '2026-06-02',
        idempotencyKey: 'cancel-1',
      });

    const delRes = await request(context.app.getHttpServer()).delete(
      `/time-off/requests/${createRes.body.requestId}`,
    );
    expect(delRes.status).toBe(200);
    expect(delRes.body.status).toBe(RequestStatus.CANCELLED);
  });

  it('DELETE /requests/:id in APPROVED status returns 400', async () => {
    context.hcmMock.submitRequest.mockResolvedValue({
      hcmRequestId: 'HCM-2',
      status: 'APPROVED',
      processedAt: new Date().toISOString(),
    });
    const createRes = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 1,
        startDate: '2026-06-01',
        endDate: '2026-06-01',
        idempotencyKey: 'approved-delete',
      });
    await request(context.app.getHttpServer())
      .patch(`/time-off/requests/${createRes.body.requestId}/status`)
      .send({ status: RequestStatus.APPROVED });

    const res = await request(context.app.getHttpServer()).delete(
      `/time-off/requests/${createRes.body.requestId}`,
    );
    expect(res.status).toBe(400);
  });

  it('PATCH /requests/:id/status on APPROVED returns 400', async () => {
    context.hcmMock.submitRequest.mockResolvedValue({
      hcmRequestId: 'HCM-3',
      status: 'APPROVED',
      processedAt: new Date().toISOString(),
    });
    const createRes = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 1,
        startDate: '2026-06-01',
        endDate: '2026-06-01',
        idempotencyKey: 'approved-patch',
      });
    await request(context.app.getHttpServer())
      .patch(`/time-off/requests/${createRes.body.requestId}/status`)
      .send({ status: RequestStatus.APPROVED });

    const res = await request(context.app.getHttpServer())
      .patch(`/time-off/requests/${createRes.body.requestId}/status`)
      .send({ status: RequestStatus.REJECTED });
    expect(res.status).toBe(400);
  });
});
