import { ConfigService } from '@nestjs/config';
import { BalanceService } from '../../src/balance/balance.service';
import { EmployeeBalanceEntity } from '../../src/balance/entities/employee-balance.entity';
import { HcmTimeoutException } from '../../src/hcm-client/exceptions/hcm-timeout.exception';

describe('BalanceService (unit)', () => {
  let service: BalanceService;
  const repository = {
    findOne: jest.fn(),
    update: jest.fn(),
    findOneByOrFail: jest.fn(),
  };
  const hcmClient = { getBalance: jest.fn() };

  beforeEach(() => {
    jest.clearAllMocks();
    service = new BalanceService(
      repository as never,
      hcmClient as never,
      {
        get: jest.fn().mockReturnValue(60),
      } as unknown as ConfigService,
    );
  });

  it('calculateAvailable returns hcm_available_days - pending_days', () => {
    const balance = {
      hcmAvailableDays: '10.00',
      pendingDays: '3.00',
    } as EmployeeBalanceEntity;

    expect(service.calculateAvailable(balance)).toBe(7);
  });

  it('calculateAvailable returns 0 if negative', () => {
    const balance = {
      hcmAvailableDays: '2.00',
      pendingDays: '5.00',
    } as EmployeeBalanceEntity;

    expect(service.calculateAvailable(balance)).toBe(0);
  });

  it('isStale returns true when sync date is past threshold', () => {
    const staleDate = new Date(Date.now() - 61 * 60 * 1000);
    const balance = { hcmLastSyncedAt: staleDate } as EmployeeBalanceEntity;

    expect(service.isStale(balance)).toBe(true);
  });

  it('isStale returns false when sync date is within threshold', () => {
    const freshDate = new Date(Date.now() - 20 * 60 * 1000);
    const balance = { hcmLastSyncedAt: freshDate } as EmployeeBalanceEntity;

    expect(service.isStale(balance)).toBe(false);
  });

  it('getBalance throws not found when balance does not exist', async () => {
    repository.findOne.mockResolvedValue(null);
    await expect(
      service.getBalance('EMP404', 'MX', 'VACATION' as never),
    ).rejects.toThrow('Balance not found for employee/location/leave type');
  });

  it('getBalance returns local response when balance is not stale', async () => {
    repository.findOne.mockResolvedValue({
      id: 'b1',
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: 'VACATION',
      hcmAvailableDays: '10.00',
      pendingDays: '2.00',
      hcmLastSyncedAt: new Date(),
      version: 1,
    });

    const result = await service.getBalance('EMP001', 'MX', 'VACATION' as never);

    expect(result.stale).toBe(false);
    expect(result.availableDays).toBe(8);
    expect(hcmClient.getBalance).not.toHaveBeenCalled();
  });

  it('getBalance refreshes from HCM when stale and HCM succeeds', async () => {
    const stale = new Date(Date.now() - 2 * 60 * 60 * 1000);
    repository.findOne.mockResolvedValue({
      id: 'b1',
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: 'VACATION',
      hcmAvailableDays: '10.00',
      pendingDays: '2.00',
      hcmLastSyncedAt: stale,
      version: 1,
    });
    hcmClient.getBalance.mockResolvedValue({
      availableDays: 12,
      asOf: new Date().toISOString(),
    });
    repository.findOneByOrFail.mockResolvedValue({
      id: 'b1',
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: 'VACATION',
      hcmAvailableDays: '12.00',
      pendingDays: '2.00',
      hcmLastSyncedAt: new Date(),
      version: 2,
    });

    const result = await service.getBalance('EMP001', 'MX', 'VACATION' as never);

    expect(repository.update).toHaveBeenCalled();
    expect(result.hcmAvailableDays).toBe(12);
    expect(result.stale).toBe(false);
  });

  it('getBalance returns stale local response when HCM times out', async () => {
    const stale = new Date(Date.now() - 2 * 60 * 60 * 1000);
    repository.findOne.mockResolvedValue({
      id: 'b1',
      employeeId: 'EMP001',
      locationId: 'MX',
      leaveType: 'VACATION',
      hcmAvailableDays: '10.00',
      pendingDays: '2.00',
      hcmLastSyncedAt: stale,
      version: 1,
    });
    hcmClient.getBalance.mockRejectedValue(new HcmTimeoutException());

    const result = await service.getBalance('EMP001', 'MX', 'VACATION' as never);

    expect(result.stale).toBe(true);
    expect(result.availableDays).toBe(8);
  });
});
