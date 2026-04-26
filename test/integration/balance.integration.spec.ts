import request from 'supertest';
import { LeaveType } from '../../src/common/enums/leave-type.enum';
import { HcmTimeoutException } from '../../src/hcm-client/exceptions/hcm-timeout.exception';
import {
  clearDatabase,
  closeTestApp,
  createTestApp,
  TestContext,
} from '../helpers/create-test-app';

describe('Balance integration', () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await clearDatabase(context);
    context.hcmMock.getBalance.mockReset();
  });

  afterAll(async () => {
    await closeTestApp(context);
  });

  it('GET /balances returns local data when not stale', async () => {
    await context.repositories.balance.save({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
      hcmAvailableDays: '10.00',
      pendingDays: '2.00',
      hcmLastSyncedAt: new Date(),
      version: 1,
    });

    const res = await request(context.app.getHttpServer()).get(
      '/time-off/balances/EMP001?locationId=MX&leaveType=VACATION',
    );

    expect(res.status).toBe(200);
    expect(res.body.availableDays).toBe(8);
    expect(res.body.stale).toBe(false);
    expect(context.hcmMock.getBalance).not.toHaveBeenCalled();
  });

  it('GET /balances returns stale true and local data when HCM fails', async () => {
    await context.repositories.balance.save({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
      hcmAvailableDays: '10.00',
      pendingDays: '2.00',
      hcmLastSyncedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      version: 1,
    });
    context.hcmMock.getBalance.mockRejectedValue(new HcmTimeoutException());

    const res = await request(context.app.getHttpServer()).get(
      '/time-off/balances/EMP001?locationId=MX&leaveType=VACATION',
    );

    expect(res.status).toBe(200);
    expect(res.body.stale).toBe(true);
    expect(res.body.availableDays).toBe(8);
  });

  it('GET /balances calls HCM and updates local when stale', async () => {
    await context.repositories.balance.save({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
      hcmAvailableDays: '10.00',
      pendingDays: '2.00',
      hcmLastSyncedAt: new Date(Date.now() - 2 * 60 * 60 * 1000),
      version: 1,
    });
    context.hcmMock.getBalance.mockResolvedValue({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: 'VACATION',
      availableDays: 12,
      totalAssigned: 15,
      usedDays: 3,
      asOf: new Date().toISOString(),
    });

    const res = await request(context.app.getHttpServer()).get(
      '/time-off/balances/EMP001?locationId=MX&leaveType=VACATION',
    );

    expect(res.status).toBe(200);
    expect(res.body.hcmAvailableDays).toBe(12);
    expect(res.body.stale).toBe(false);
  });

  it('GET /balances returns 404 if balance does not exist', async () => {
    const res = await request(context.app.getHttpServer()).get(
      '/time-off/balances/EMP999?locationId=MX&leaveType=VACATION',
    );
    expect(res.status).toBe(404);
  });
});
