import { SyncService } from '../../src/sync/sync.service';
import { UnauthorizedException } from '@nestjs/common';
import { LeaveType } from '../../src/common/enums/leave-type.enum';

describe('SyncService (unit)', () => {
  let service: SyncService;
  const dataSource = { transaction: jest.fn() };
  const syncLogRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    create: jest.fn((v) => v),
  };
  const snapshotRepository = { insert: jest.fn() };
  const balanceRepository = {
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn((v) => v),
    update: jest.fn(),
    find: jest.fn(),
  };
  const hcmClientService = {
    verifyWebhookSignature: jest.fn(),
    getBalance: jest.fn(),
  };
  const auditService = { log: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    dataSource.transaction.mockImplementation(
      async (cb: (entityManager: unknown) => unknown) =>
        cb({
      getRepository: () => ({
        findOne: jest.fn(),
        create: jest.fn((v) => v),
        save: jest.fn(),
        update: jest.fn().mockResolvedValue({ affected: 1 }),
        insert: jest.fn(),
      }),
        }),
    );
    service = new SyncService(
      dataSource as never,
      syncLogRepository as never,
      snapshotRepository as never,
      balanceRepository as never,
      hcmClientService as never,
      auditService as never,
    );
  });

  it('shouldDiscardBatch returns true if generatedAt is older than latest success', () => {
    const generatedAt = new Date('2026-01-01T00:00:00.000Z');
    const latest = new Date('2026-01-02T00:00:00.000Z');
    expect(service.shouldDiscardBatch(generatedAt, latest)).toBe(true);
  });

  it('shouldDiscardBatch returns false if generatedAt is newer', () => {
    const generatedAt = new Date('2026-01-03T00:00:00.000Z');
    const latest = new Date('2026-01-02T00:00:00.000Z');
    expect(service.shouldDiscardBatch(generatedAt, latest)).toBe(false);
  });

  it('shouldDiscardBatch returns false if there is no previous batch', () => {
    const generatedAt = new Date('2026-01-03T00:00:00.000Z');
    expect(service.shouldDiscardBatch(generatedAt)).toBe(false);
  });

  it('processBatch throws bad request when no records', async () => {
    await expect(
      service.processBatch({
        batchId: 'b',
        generatedAt: new Date().toISOString(),
        records: [],
      }),
    ).rejects.toThrow('Batch must include at least one record');
  });

  it('processWebhook throws 401 for invalid signature', async () => {
    hcmClientService.verifyWebhookSignature.mockReturnValue(false);

    await expect(
      service.processWebhook(
        {
          eventId: 'evt',
          eventType: 'BALANCE_UPDATED' as never,
          occurredAt: new Date().toISOString(),
          employeeId: 'E',
          locationId: 'MX',
          leaveType: LeaveType.VACATION,
          newAvailableDays: 10,
          reason: 'manual',
        },
        'sig',
        '{}',
      ),
    ).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('processRealtimeSync syncs balance from HCM', async () => {
    hcmClientService.getBalance.mockResolvedValue({
      availableDays: 10,
      asOf: new Date().toISOString(),
    });
    balanceRepository.findOne.mockResolvedValue(null);

    const response = await service.processRealtimeSync(
      'EMP001',
      'MX',
      LeaveType.VACATION,
    );

    expect(response.status).toBe('SYNCED');
    expect(hcmClientService.getBalance).toHaveBeenCalled();
  });
});
