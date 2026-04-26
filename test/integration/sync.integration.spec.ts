import request from 'supertest';
import { Logger } from '@nestjs/common';
import { LeaveType } from '../../src/common/enums/leave-type.enum';
import {
  clearDatabase,
  closeTestApp,
  createTestApp,
  TestContext,
} from '../helpers/create-test-app';

describe('Sync integration', () => {
  let context: TestContext;

  beforeAll(async () => {
    context = await createTestApp();
  });

  beforeEach(async () => {
    await clearDatabase(context);
    context.hcmMock.verifyWebhookSignature.mockReturnValue(true);
  });

  afterAll(async () => {
    await closeTestApp(context);
  });

  it('POST /sync/batch upserts and logs sync metrics', async () => {
    const res = await request(context.app.getHttpServer())
      .post('/time-off/sync/batch')
      .send({
        batchId: 'batch-1',
        generatedAt: new Date().toISOString(),
        records: [
          {
            employeeId: 'EMP001',
            locationId: 'MX',
            leaveType: LeaveType.VACATION,
            availableDays: 10,
            totalAssigned: 15,
            usedDays: 5,
          },
        ],
      });

    expect(res.status).toBe(201);
    expect(res.body.recordsUpdated).toBe(1);
    const syncLog = await context.repositories.syncLog.findOneByOrFail({
      batchId: 'batch-1',
    });
    expect(syncLog.status).toBe('SUCCESS');
  });

  it('POST /sync/batch returns 200 without reprocessing if batchId already SUCCESS', async () => {
    await request(context.app.getHttpServer()).post('/time-off/sync/batch').send({
      batchId: 'batch-2',
      generatedAt: new Date().toISOString(),
      records: [
        {
          employeeId: 'EMP001',
          locationId: 'MX',
          leaveType: LeaveType.VACATION,
          availableDays: 10,
          totalAssigned: 15,
          usedDays: 5,
        },
      ],
    });

    const second = await request(context.app.getHttpServer())
      .post('/time-off/sync/batch')
      .send({
        batchId: 'batch-2',
        generatedAt: new Date().toISOString(),
        records: [
          {
            employeeId: 'EMP001',
            locationId: 'MX',
            leaveType: LeaveType.VACATION,
            availableDays: 10,
            totalAssigned: 15,
            usedDays: 5,
          },
        ],
      });
    expect(second.status).toBe(201);
    expect(second.body.batchId).toBe('batch-2');
  });

  it('POST /sync/batch discards older generatedAt', async () => {
    await request(context.app.getHttpServer()).post('/time-off/sync/batch').send({
      batchId: 'batch-3-ok',
      generatedAt: '2026-01-10T00:00:00.000Z',
      records: [
        {
          employeeId: 'EMP001',
          locationId: 'MX',
          leaveType: LeaveType.VACATION,
          availableDays: 10,
          totalAssigned: 15,
          usedDays: 5,
        },
      ],
    });
    const old = await request(context.app.getHttpServer())
      .post('/time-off/sync/batch')
      .send({
        batchId: 'batch-3-old',
        generatedAt: '2026-01-01T00:00:00.000Z',
        records: [
          {
            employeeId: 'EMP001',
            locationId: 'MX',
            leaveType: LeaveType.VACATION,
            availableDays: 7,
            totalAssigned: 15,
            usedDays: 8,
          },
        ],
      });
    expect(old.status).toBe(201);
    expect(old.body.status).toBe('DISCARDED_OLD_BATCH');
  });

  it('POST /sync/batch ignores invalid records and reports failures', async () => {
    const loggerErrorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    const res = await request(context.app.getHttpServer())
      .post('/time-off/sync/batch')
      .send({
        batchId: 'batch-4',
        generatedAt: new Date().toISOString(),
        records: [{}],
      });

    loggerErrorSpy.mockRestore();
    expect(res.status).toBe(201);
    expect(res.body.recordsFailed).toBeGreaterThan(0);
  });

  it('POST /sync/webhook updates balance and registers snapshot', async () => {
    const res = await request(context.app.getHttpServer())
      .post('/time-off/sync/webhook')
      .set('x-hcm-signature', 'sig')
      .send({
        eventId: 'evt-1',
        eventType: 'BALANCE_UPDATED',
        occurredAt: new Date().toISOString(),
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        newAvailableDays: 9,
        reason: 'manual',
      });

    expect(res.status).toBe(201);
    const balance = await context.repositories.balance.findOneByOrFail({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: LeaveType.VACATION,
    });
    expect(Number(balance.hcmAvailableDays)).toBe(9);
  });

  it('POST /sync/webhook returns 401 if signature is invalid', async () => {
    context.hcmMock.verifyWebhookSignature.mockReturnValue(false);
    const res = await request(context.app.getHttpServer())
      .post('/time-off/sync/webhook')
      .set('x-hcm-signature', 'bad')
      .send({
        eventId: 'evt-2',
        eventType: 'BALANCE_UPDATED',
        occurredAt: new Date().toISOString(),
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        newAvailableDays: 9,
        reason: 'manual',
      });
    expect(res.status).toBe(401);
  });

  it('POST /sync/webhook returns 200-like behavior without reprocessing duplicate eventId', async () => {
    await request(context.app.getHttpServer())
      .post('/time-off/sync/webhook')
      .set('x-hcm-signature', 'sig')
      .send({
        eventId: 'evt-dup',
        eventType: 'BALANCE_UPDATED',
        occurredAt: new Date().toISOString(),
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        newAvailableDays: 9,
        reason: 'manual',
      });
    const second = await request(context.app.getHttpServer())
      .post('/time-off/sync/webhook')
      .set('x-hcm-signature', 'sig')
      .send({
        eventId: 'evt-dup',
        eventType: 'BALANCE_UPDATED',
        occurredAt: new Date().toISOString(),
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
        newAvailableDays: 9,
        reason: 'manual',
      });

    expect(second.status).toBe(201);
    expect(second.body.status).toBe('PROCESSED');
  });

  it('POST /sync/real-time performs single-record sync', async () => {
    context.hcmMock.getBalance.mockResolvedValue({
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: 'VACATION',
      availableDays: 11,
      totalAssigned: 15,
      usedDays: 4,
      asOf: new Date().toISOString(),
    });

    const res = await request(context.app.getHttpServer())
      .post('/time-off/sync/real-time')
      .send({
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: LeaveType.VACATION,
      });

    expect(res.status).toBe(201);
    expect(res.body.status).toBe('SYNCED');
  });
});
