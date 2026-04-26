import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SchedulerRegistry } from '@nestjs/schedule';
import { CronJob } from 'cron';
import { SyncService } from './sync.service';

@Injectable()
export class CronService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(CronService.name);
  private readonly cronJobName = 'reconciliation-cron';

  constructor(
    private readonly syncService: SyncService,
    private readonly configService: ConfigService,
    private readonly schedulerRegistry: SchedulerRegistry,
  ) {}

  onModuleInit(): void {
    const configuredSchedule = this.configService.get<string>(
      'sync.cronReconciliationSchedule',
      '0 * * * *',
    );
    const schedule = configuredSchedule?.trim() || '0 * * * *';

    const job = new CronJob(schedule, () => {
      void this.runReconciliation();
    });

    this.schedulerRegistry.addCronJob(this.cronJobName, job);
    job.start();
    this.logger.log(`Reconciliation cron registered with schedule "${schedule}"`);
  }

  onModuleDestroy(): void {
    try {
      const job = this.schedulerRegistry.getCronJob(this.cronJobName);
      job.stop();
      this.schedulerRegistry.deleteCronJob(this.cronJobName);
    } catch {
      // no-op if job was never registered
    }
  }

  async runReconciliation(): Promise<void> {
    const staleThreshold = this.configService.get<number>(
      'sync.staleThresholdMinutes',
      60,
    );
    this.logger.log(
      `Starting reconciliation run with stale threshold ${staleThreshold} minutes`,
    );
    try {
      await this.syncService.reconcileStaleBalances(staleThreshold);
      this.logger.log('Reconciliation run completed successfully');
    } catch (error) {
      this.logger.error('Reconciliation run failed', error as Error);
    }
  }
}
