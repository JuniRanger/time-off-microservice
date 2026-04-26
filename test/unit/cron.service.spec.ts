import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronService } from '../../src/sync/cron.service';
import { Logger } from '@nestjs/common';
import { CronJob } from 'cron';

describe('CronService (unit)', () => {
  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('registers cron job with configured schedule', () => {
    const syncService = { reconcileStaleBalances: jest.fn() };
    const schedulerRegistry = {
      addCronJob: jest.fn(),
      getCronJob: jest.fn(),
      deleteCronJob: jest.fn(),
    } as unknown as SchedulerRegistry;
    const configService = {
      get: jest.fn((key: string, defaultValue: string | number) => {
        if (key === 'sync.cronReconciliationSchedule') {
          return '*/15 * * * *';
        }
        return defaultValue;
      }),
    } as unknown as ConfigService;

    const service = new CronService(
      syncService as never,
      configService,
      schedulerRegistry,
    );
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const startSpy = jest
      .spyOn(CronJob.prototype, 'start')
      .mockImplementation(() => undefined);

    service.onModuleInit();

    expect((schedulerRegistry.addCronJob as jest.Mock)).toHaveBeenCalledWith(
      'reconciliation-cron',
      expect.any(Object),
    );
    expect(logSpy).toHaveBeenCalledWith(
      'Reconciliation cron registered with schedule "*/15 * * * *"',
    );
    startSpy.mockRestore();
  });

  it('registers cron job with fallback schedule when config is blank', () => {
    const syncService = { reconcileStaleBalances: jest.fn() };
    const schedulerRegistry = {
      addCronJob: jest.fn(),
      getCronJob: jest.fn(),
      deleteCronJob: jest.fn(),
    } as unknown as SchedulerRegistry;
    const configService = {
      get: jest.fn((key: string, defaultValue: string | number) => {
        if (key === 'sync.cronReconciliationSchedule') {
          return '   ';
        }
        return defaultValue;
      }),
    } as unknown as ConfigService;

    const service = new CronService(
      syncService as never,
      configService,
      schedulerRegistry,
    );
    const logSpy = jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    const startSpy = jest
      .spyOn(CronJob.prototype, 'start')
      .mockImplementation(() => undefined);

    service.onModuleInit();

    expect(logSpy).toHaveBeenCalledWith(
      'Reconciliation cron registered with schedule "0 * * * *"',
    );
    startSpy.mockRestore();
  });

  it('runReconciliation calls syncService with configured threshold', async () => {
    const syncService = { reconcileStaleBalances: jest.fn() };
    const configService = {
      get: jest.fn().mockReturnValue(45),
    } as unknown as ConfigService;
    const schedulerRegistry = {
      addCronJob: jest.fn(),
      getCronJob: jest.fn(),
      deleteCronJob: jest.fn(),
    } as unknown as SchedulerRegistry;

    const service = new CronService(
      syncService as never,
      configService,
      schedulerRegistry,
    );
    await service.runReconciliation();

    expect(syncService.reconcileStaleBalances).toHaveBeenCalledWith(45);
  });

  it('runReconciliation uses default threshold when config is missing', async () => {
    const syncService = { reconcileStaleBalances: jest.fn() };
    const configService = {
      get: jest.fn((_: string, defaultValue: number) => defaultValue),
    } as unknown as ConfigService;
    const schedulerRegistry = {
      addCronJob: jest.fn(),
      getCronJob: jest.fn(),
      deleteCronJob: jest.fn(),
    } as unknown as SchedulerRegistry;
    const service = new CronService(
      syncService as never,
      configService,
      schedulerRegistry,
    );
    await service.runReconciliation();

    expect(syncService.reconcileStaleBalances).toHaveBeenCalledWith(60);
  });

  it('runReconciliation logs and swallows errors', async () => {
    const syncService = {
      reconcileStaleBalances: jest.fn().mockRejectedValue(new Error('cron-fail')),
    };
    const configService = {
      get: jest.fn((_: string, defaultValue: number) => defaultValue),
    } as unknown as ConfigService;
    const schedulerRegistry = {
      addCronJob: jest.fn(),
      getCronJob: jest.fn(),
      deleteCronJob: jest.fn(),
    } as unknown as SchedulerRegistry;
    const service = new CronService(
      syncService as never,
      configService,
      schedulerRegistry,
    );
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);

    await expect(service.runReconciliation()).resolves.toBeUndefined();
    expect(errorSpy).toHaveBeenCalledWith(
      'Reconciliation run failed',
      expect.any(Error),
    );
  });

  it('onModuleDestroy stops and removes registered job', () => {
    const stop = jest.fn();
    const schedulerRegistry = {
      addCronJob: jest.fn(),
      getCronJob: jest.fn().mockReturnValue({ stop }),
      deleteCronJob: jest.fn(),
    } as unknown as SchedulerRegistry;
    const service = new CronService(
      { reconcileStaleBalances: jest.fn() } as never,
      { get: jest.fn() } as never,
      schedulerRegistry,
    );

    service.onModuleDestroy();

    expect(stop).toHaveBeenCalled();
    expect((schedulerRegistry.deleteCronJob as jest.Mock)).toHaveBeenCalledWith(
      'reconciliation-cron',
    );
  });

  it('onModuleDestroy no-ops when job is missing', () => {
    const schedulerRegistry = {
      addCronJob: jest.fn(),
      getCronJob: jest.fn().mockImplementation(() => {
        throw new Error('missing');
      }),
      deleteCronJob: jest.fn(),
    } as unknown as SchedulerRegistry;
    const service = new CronService(
      { reconcileStaleBalances: jest.fn() } as never,
      { get: jest.fn() } as never,
      schedulerRegistry,
    );

    expect(() => service.onModuleDestroy()).not.toThrow();
  });
});
