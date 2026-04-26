import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, LessThan, Repository } from 'typeorm';
import { EmployeeBalanceEntity } from '../balance/entities/employee-balance.entity';
import { AuditService } from '../audit/audit.service';
import { HcmClientService } from '../hcm-client/hcm-client.service';
import {
  SyncLogEntity,
} from './entities/sync-log.entity';
import { BalanceSnapshotLogEntity } from './entities/balance-snapshot-log.entity';
import { ProcessBatchDto } from './dto/process-batch.dto';
import { ProcessWebhookDto } from './dto/process-webhook.dto';
import { LeaveType } from '../common/enums/leave-type.enum';
import { SyncStatus } from './enums/sync-status.enum';
import { SyncType } from './enums/sync-type.enum';
import { WebhookEventType } from './enums/webhook-event-type.enum';

@Injectable()
export class SyncService {
  private readonly logger = new Logger(SyncService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(SyncLogEntity)
    private readonly syncLogRepository: Repository<SyncLogEntity>,
    @InjectRepository(BalanceSnapshotLogEntity)
    private readonly snapshotRepository: Repository<BalanceSnapshotLogEntity>,
    @InjectRepository(EmployeeBalanceEntity)
    private readonly balanceRepository: Repository<EmployeeBalanceEntity>,
    private readonly hcmClientService: HcmClientService,
    private readonly auditService: AuditService,
  ) {}

  async processBatch(dto: ProcessBatchDto) {
    if (!dto.records?.length) {
      throw new BadRequestException({
        error: 'INVALID_BATCH_PAYLOAD',
        message: 'Batch must include at least one record',
        details: null,
      });
    }

    const existingSuccess = await this.syncLogRepository.findOne({
      where: { batchId: dto.batchId, status: SyncStatus.SUCCESS },
    });
    if (existingSuccess) {
      return {
        batchId: dto.batchId,
        status: existingSuccess.status,
        recordsReceived: existingSuccess.recordsReceived,
        recordsUpdated: existingSuccess.recordsUpdated,
        recordsSkipped: existingSuccess.recordsSkipped,
        recordsFailed: existingSuccess.recordsFailed,
        processedAt: existingSuccess.completedAt?.toISOString(),
      };
    }

    const generatedAt = new Date(dto.generatedAt);
    const lastSuccess = await this.syncLogRepository.findOne({
      where: { status: SyncStatus.SUCCESS },
      order: { generatedAt: 'DESC' },
    });
    if (this.shouldDiscardBatch(generatedAt, lastSuccess?.generatedAt)) {
      this.logger.warn(`Discarding stale batch ${dto.batchId}`);
      return {
        batchId: dto.batchId,
        status: 'DISCARDED_OLD_BATCH',
        recordsReceived: dto.records.length,
        recordsUpdated: 0,
        recordsSkipped: dto.records.length,
        recordsFailed: 0,
      };
    }

    const syncLog = await this.syncLogRepository.save(
      this.syncLogRepository.create({
        batchId: dto.batchId,
        syncType: SyncType.BATCH,
        triggeredBy: 'manual',
        generatedAt,
        recordsReceived: dto.records.length,
        recordsUpdated: 0,
        recordsSkipped: 0,
        recordsFailed: 0,
        status: SyncStatus.RUNNING,
      }),
    );

    let updated = 0;
    let skipped = 0;
    let failed = 0;

    for (const record of dto.records) {
      try {
        const existingBalance = await this.balanceRepository.findOne({
          where: {
            employeeId: record.employeeId,
            locationId: record.locationId,
            leaveType: record.leaveType,
          },
        });

        if (!existingBalance) {
          await this.dataSource.transaction(async (manager) => {
            const created = manager.getRepository(EmployeeBalanceEntity).create({
              employeeId: record.employeeId,
              locationId: record.locationId,
              leaveType: record.leaveType,
              hcmAvailableDays: record.availableDays.toFixed(2),
              pendingDays: '0.00',
              hcmLastSyncedAt: generatedAt,
              version: 1,
            });
            await manager.getRepository(EmployeeBalanceEntity).save(created);
            await manager.getRepository(BalanceSnapshotLogEntity).insert({
              employeeId: record.employeeId,
              locationId: record.locationId,
              leaveType: record.leaveType,
              hcmValue: record.availableDays.toFixed(2),
              localValue: record.availableDays.toFixed(2),
              delta: '0.00',
              source: 'HCM',
              reason: 'batch_sync',
            });
          });
          updated += 1;
          continue;
        }

        const currentLocal = Number(existingBalance.hcmAvailableDays);
        if (currentLocal === record.availableDays) {
          skipped += 1;
          continue;
        }

        await this.dataSource.transaction(async (manager) => {
          const result = await manager.getRepository(EmployeeBalanceEntity).update(
            { id: existingBalance.id, version: existingBalance.version },
            {
              hcmAvailableDays: record.availableDays.toFixed(2),
              hcmLastSyncedAt: generatedAt,
              version: existingBalance.version + 1,
            },
          );
          if (!result.affected) {
            throw new ConflictException({
              error: 'OPTIMISTIC_LOCK_CONFLICT',
              message: 'Balance was modified concurrently, please retry',
              details: null,
            });
          }

          await manager.getRepository(BalanceSnapshotLogEntity).insert({
            employeeId: record.employeeId,
            locationId: record.locationId,
            leaveType: record.leaveType,
            hcmValue: record.availableDays.toFixed(2),
            localValue: currentLocal.toFixed(2),
            delta: (record.availableDays - currentLocal).toFixed(2),
            source: 'HCM',
            reason: 'batch_sync',
          });
        });
        updated += 1;
      } catch (error) {
        failed += 1;
        this.logger.error(`Batch record failed for ${record.employeeId}`, error as Error);
      }
    }

    const finalStatus =
      failed === 0
        ? SyncStatus.SUCCESS
        : updated === 0
          ? SyncStatus.FAILED
          : SyncStatus.PARTIAL_SUCCESS;
    const completedAt = new Date();
    const durationMs = completedAt.getTime() - syncLog.startedAt.getTime();

    await this.syncLogRepository.update(syncLog.id, {
      recordsUpdated: updated,
      recordsSkipped: skipped,
      recordsFailed: failed,
      status: finalStatus,
      completedAt,
      durationMs,
    });

    return {
      batchId: dto.batchId,
      status: finalStatus,
      recordsReceived: dto.records.length,
      recordsUpdated: updated,
      recordsSkipped: skipped,
      recordsFailed: failed,
      processedAt: completedAt.toISOString(),
    };
  }

  shouldDiscardBatch(generatedAt: Date, lastSuccessGeneratedAt?: Date): boolean {
    if (!lastSuccessGeneratedAt) {
      return false;
    }
    return generatedAt < lastSuccessGeneratedAt;
  }

  async processWebhook(body: ProcessWebhookDto, signature: string, rawBody: string) {
    if (!this.hcmClientService.verifyWebhookSignature(rawBody, signature)) {
      throw new UnauthorizedException({
        error: 'INVALID_WEBHOOK_SIGNATURE',
        message: 'Invalid webhook signature',
        details: null,
      });
    }

    if (!Object.values(WebhookEventType).includes(body.eventType)) {
      throw new BadRequestException({
        error: 'INVALID_WEBHOOK_PAYLOAD',
        message: 'Unsupported eventType',
        details: null,
      });
    }

    const existingEvent = await this.syncLogRepository.findOne({
      where: { batchId: body.eventId, syncType: SyncType.WEBHOOK },
    });
    if (existingEvent) {
      return { eventId: body.eventId, status: 'PROCESSED' };
    }

    await this.dataSource.transaction(async (manager) => {
      const balanceRepo = manager.getRepository(EmployeeBalanceEntity);
      const current = await balanceRepo.findOne({
        where: {
          employeeId: body.employeeId,
          locationId: body.locationId,
          leaveType: body.leaveType,
        },
      });

      if (!current) {
        const created = balanceRepo.create({
          employeeId: body.employeeId,
          locationId: body.locationId,
          leaveType: body.leaveType,
          hcmAvailableDays: body.newAvailableDays.toFixed(2),
          pendingDays: '0.00',
          hcmLastSyncedAt: new Date(body.occurredAt),
          version: 1,
        });
        await balanceRepo.save(created);
      } else {
        const result = await balanceRepo.update(
          { id: current.id, version: current.version },
          {
            hcmAvailableDays: body.newAvailableDays.toFixed(2),
            hcmLastSyncedAt: new Date(body.occurredAt),
            version: current.version + 1,
          },
        );
        if (!result.affected) {
          throw new ConflictException({
            error: 'OPTIMISTIC_LOCK_CONFLICT',
            message: 'Balance was modified concurrently, please retry',
            details: null,
          });
        }
      }

      await manager.getRepository(BalanceSnapshotLogEntity).insert({
        employeeId: body.employeeId,
        locationId: body.locationId,
        leaveType: body.leaveType,
        hcmValue: body.newAvailableDays.toFixed(2),
        localValue: current?.hcmAvailableDays ?? body.newAvailableDays.toFixed(2),
        delta: (
          body.newAvailableDays - Number(current?.hcmAvailableDays ?? body.newAvailableDays)
        ).toFixed(2),
        source: 'HCM',
        reason: 'webhook',
      });

      await manager.getRepository(SyncLogEntity).insert({
        batchId: body.eventId,
        syncType: SyncType.WEBHOOK,
        triggeredBy: 'webhook',
        employeeId: body.employeeId,
        locationId: body.locationId,
        generatedAt: new Date(body.occurredAt),
        recordsReceived: 1,
        recordsUpdated: 1,
        recordsSkipped: 0,
        recordsFailed: 0,
        status: SyncStatus.SUCCESS,
        completedAt: new Date(),
        durationMs: 0,
      });

      await this.auditService.log('sync', body.eventId, 'webhook_received', {
        eventId: body.eventId,
        eventType: body.eventType,
      });
    });

    return { eventId: body.eventId, status: 'PROCESSED' };
  }

  async processRealtimeSync(
    employeeId: string,
    locationId: string,
    leaveType: LeaveType,
  ) {
    const hcmBalance = await this.hcmClientService.getBalance(
      employeeId,
      locationId,
      leaveType,
    );

    await this.dataSource.transaction(async (manager) => {
      const balanceRepo = manager.getRepository(EmployeeBalanceEntity);
      const current = await balanceRepo.findOne({
        where: { employeeId, locationId, leaveType },
      });

      if (!current) {
        await balanceRepo.save(
          balanceRepo.create({
            employeeId,
            locationId,
            leaveType,
            hcmAvailableDays: hcmBalance.availableDays.toFixed(2),
            pendingDays: '0.00',
            hcmLastSyncedAt: new Date(hcmBalance.asOf),
            version: 1,
          }),
        );
      } else {
        const result = await balanceRepo.update(
          { id: current.id, version: current.version },
          {
            hcmAvailableDays: hcmBalance.availableDays.toFixed(2),
            hcmLastSyncedAt: new Date(hcmBalance.asOf),
            version: current.version + 1,
          },
        );
        if (!result.affected) {
          throw new ConflictException({
            error: 'OPTIMISTIC_LOCK_CONFLICT',
            message: 'Balance was modified concurrently, please retry',
            details: null,
          });
        }
      }
    });

    return {
      employeeId,
      locationId,
      leaveType,
      hcmAvailableDays: hcmBalance.availableDays,
      status: 'SYNCED',
    };
  }

  async reconcileStaleBalances(staleThresholdMinutes: number) {
    const thresholdDate = new Date(Date.now() - staleThresholdMinutes * 60 * 1000);
    const staleBalances = await this.balanceRepository.find({
      where: { hcmLastSyncedAt: LessThan(thresholdDate) },
    });

    const syncLog = await this.syncLogRepository.save(
      this.syncLogRepository.create({
        batchId: `cron-${Date.now()}`,
        syncType: SyncType.CRON,
        triggeredBy: 'cron',
        generatedAt: new Date(),
        recordsReceived: staleBalances.length,
        recordsUpdated: 0,
        recordsSkipped: 0,
        recordsFailed: 0,
        status: SyncStatus.RUNNING,
      }),
    );

    let recordsUpdated = 0;
    let recordsSkipped = 0;
    let recordsFailed = 0;

    for (const balance of staleBalances) {
      try {
        const hcm = await this.hcmClientService.getBalance(
          balance.employeeId,
          balance.locationId,
          balance.leaveType,
        );
        if (Number(balance.hcmAvailableDays) === hcm.availableDays) {
          recordsSkipped += 1;
          continue;
        }

        await this.dataSource.transaction(async (manager) => {
          const result = await manager.getRepository(EmployeeBalanceEntity).update(
            { id: balance.id, version: balance.version },
            {
              hcmAvailableDays: hcm.availableDays.toFixed(2),
              hcmLastSyncedAt: new Date(hcm.asOf),
              version: balance.version + 1,
            },
          );
          if (!result.affected) {
            throw new ConflictException({
              error: 'OPTIMISTIC_LOCK_CONFLICT',
              message: 'Balance was modified concurrently, please retry',
              details: null,
            });
          }

          await manager.getRepository(BalanceSnapshotLogEntity).insert({
            employeeId: balance.employeeId,
            locationId: balance.locationId,
            leaveType: balance.leaveType,
            hcmValue: hcm.availableDays.toFixed(2),
            localValue: balance.hcmAvailableDays,
            delta: (hcm.availableDays - Number(balance.hcmAvailableDays)).toFixed(2),
            source: 'HCM',
            reason: 'reconciliation',
          });
          await this.auditService.log('balance', balance.id, 'balance_stale_detected', {
            previousValue: Number(balance.hcmAvailableDays),
            newValue: hcm.availableDays,
          });
        });

        recordsUpdated += 1;
      } catch (error) {
        recordsFailed += 1;
        this.logger.error('Cron reconciliation failed for balance', error as Error);
      }
    }

    const completedAt = new Date();
    const finalStatus =
      recordsFailed === 0
        ? SyncStatus.SUCCESS
        : recordsUpdated > 0
          ? SyncStatus.PARTIAL_SUCCESS
          : SyncStatus.FAILED;

    await this.syncLogRepository.update(syncLog.id, {
      status: finalStatus,
      recordsUpdated,
      recordsSkipped,
      recordsFailed,
      completedAt,
      durationMs: completedAt.getTime() - syncLog.startedAt.getTime(),
    });
  }
}
