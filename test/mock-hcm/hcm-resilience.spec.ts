import { INestApplication } from '@nestjs/common';
import request from 'supertest';
import { LeaveType } from '../../src/common/enums/leave-type.enum';
import { RequestStatus } from '../../src/common/enums/request-status.enum';
import {
  clearRealHcmDatabase,
  closeRealHcmTestApp,
  createRealHcmTestApp,
  RealHcmTestContext,
} from '../helpers/create-real-hcm-test-app';
import {
  resetMockState,
  setScenario,
  startMockHcmServer,
  stopMockHcmServer,
} from './mock-hcm.helpers';

describe('HCM resilience (mock server)', () => {
  let context: RealHcmTestContext;
  let mockServer: INestApplication;

  beforeAll(async () => {
    mockServer = await startMockHcmServer(3001);
    context = await createRealHcmTestApp();
  });

  beforeEach(async () => {
    resetMockState();
    await clearRealHcmDatabase(context);
    await context.repositories.balance.save({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
      hcmAvailableDays: '10.00',
      pendingDays: '0.00',
      hcmLastSyncedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      version: 1,
    });
  });

  afterAll(async () => {
    if (context) {
      await closeRealHcmTestApp(context);
    }
    await stopMockHcmServer(mockServer);
  });

  it('HCM timeout in getBalance returns local stale=true', async () => {
    setScenario('timeout');
    const res = await request(context.app.getHttpServer()).get(
      '/time-off/balances/EMP001?locationId=MX&leaveType=VACATION',
    );
    expect(res.status).toBe(200);
    expect(res.body.stale).toBe(true);
  });

  it('mock-hcm returns 401 when Authorization header is missing', async () => {
    process.env.HCM_AUTH_TOKEN = 'token';
    const res = await request(mockServer.getHttpServer()).get(
      '/hcm/balance?employeeId=EMP001&locationId=MX&leaveType=VACATION',
    );
    expect(res.status).toBe(401);
    expect(res.body.error).toBe('UNAUTHORIZED_SERVICE');
  });

  it('mock-hcm returns success with valid Authorization token', async () => {
    process.env.HCM_AUTH_TOKEN = 'token';
    const res = await request(mockServer.getHttpServer())
      .get('/hcm/balance?employeeId=EMP001&locationId=MX&leaveType=VACATION')
      .set('Authorization', 'Bearer token');
    expect(res.status).toBe(200);
    expect(res.body.employeeId).toBe('EMP001');
  });

  it('HCM 503 on approval keeps request PENDING and responds 503', async () => {
    setScenario('server_error');
    const createRes = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 2,
        startDate: '2026-06-01',
        endDate: '2026-06-02',
        idempotencyKey: 'resilience-503',
      });

    const approveRes = await request(context.app.getHttpServer())
      .patch(`/time-off/requests/${createRes.body.requestId}/status`)
      .send({ status: RequestStatus.APPROVED });
    expect(approveRes.status).toBe(503);

    const saved = await context.repositories.requests.findOneByOrFail({
      id: createRes.body.requestId,
    });
    expect(saved.status).toBe(RequestStatus.PENDING);
  });

  it('HCM 422 on approval makes request REJECTED and releases pending_days', async () => {
    setScenario('insufficient_balance');
    const createRes = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 2,
        startDate: '2026-06-01',
        endDate: '2026-06-02',
        idempotencyKey: 'resilience-422',
      });
    const approveRes = await request(context.app.getHttpServer())
      .patch(`/time-off/requests/${createRes.body.requestId}/status`)
      .send({ status: RequestStatus.APPROVED });
    expect(approveRes.status).toBe(422);

    const saved = await context.repositories.requests.findOneByOrFail({
      id: createRes.body.requestId,
    });
    const balance = await context.repositories.balance.findOneByOrFail({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
    });
    expect(saved.status).toBe(RequestStatus.REJECTED);
    expect(Number(balance.pendingDays)).toBe(0);
  });

  it('retry succeeds on second attempt after 503 then request APPROVED', async () => {
    setScenario('retry_success_second');
    const createRes = await request(context.app.getHttpServer())
      .post('/time-off/requests')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        requestedDays: 1,
        startDate: '2026-06-01',
        endDate: '2026-06-01',
        idempotencyKey: 'retry-second',
      });
    const approveRes = await request(context.app.getHttpServer())
      .patch(`/time-off/requests/${createRes.body.requestId}/status`)
      .send({ status: RequestStatus.APPROVED });

    expect(approveRes.status).toBe(200);
    expect(approveRes.body.status).toBe(RequestStatus.APPROVED);
  });
});
