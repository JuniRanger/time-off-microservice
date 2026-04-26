import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AuditEventEntity } from './entities/audit-event.entity';

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectRepository(AuditEventEntity)
    private readonly auditRepository: Repository<AuditEventEntity>,
  ) {}

  async log(
    entityType: string,
    entityId: string,
    eventType: string,
    metadata?: object,
  ): Promise<void> {
    try {
      await this.auditRepository.insert({
        entityType,
        entityId,
        eventType,
        metadata: JSON.stringify(metadata ?? {}),
      });
    } catch (error) {
      this.logger.error('Failed to insert audit event', error as Error);
      throw error;
    }
  }
}
