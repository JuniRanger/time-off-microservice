import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { AxiosError } from 'axios';
import { DataSource, Repository } from 'typeorm';
import { EmployeeBalanceEntity } from '../balance/entities/employee-balance.entity';
import { RequestStatus } from '../common/enums/request-status.enum';
import { TimeOffRequestEntity } from './entities/time-off-request.entity';
import { CreateTimeOffRequestDto } from './dto/create-time-off-request.dto';
import { UpdateRequestStatusDto } from './dto/update-request-status.dto';
import {
  HcmClientService,
} from '../hcm-client/hcm-client.service';
import { HcmResponseDto } from '../hcm-client/dto/hcm-response.dto';
import { HcmTimeoutException } from '../hcm-client/exceptions/hcm-timeout.exception';
import { HcmUnavailableException } from '../hcm-client/exceptions/hcm-unavailable.exception';
import { AuditService } from '../audit/audit.service';

@Injectable()
export class RequestsService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(TimeOffRequestEntity)
    private readonly requestsRepository: Repository<TimeOffRequestEntity>,
    private readonly hcmClientService: HcmClientService,
    private readonly auditService: AuditService,
  ) {}

  async create(dto: CreateTimeOffRequestDto) {
    this.validateDates(dto.startDate, dto.endDate, dto.requestedDays);

    const existing = await this.requestsRepository.findOne({
      where: { idempotencyKey: dto.idempotencyKey },
    });
    if (existing) {
      throw new ConflictException({
        error: 'DUPLICATE_REQUEST',
        message: 'Duplicate idempotencyKey',
        details: { requestId: existing.id },
      });
    }

    return this.dataSource.transaction(async (manager) => {
      const balanceRepository = manager.getRepository(EmployeeBalanceEntity);
      const requestRepository = manager.getRepository(TimeOffRequestEntity);

      const balance = await balanceRepository.findOne({
        where: {
          employeeId: dto.employeeId,
          locationId: dto.locationId,
          leaveType: dto.leaveType,
        },
      });

      if (!balance) {
        throw new NotFoundException({
          error: 'BALANCE_NOT_FOUND',
          message: 'Balance not found for request dimensions',
          details: null,
        });
      }

      const available =
        Number(balance.hcmAvailableDays) - Number(balance.pendingDays);
      if (available < dto.requestedDays) {
        throw new UnprocessableEntityException({
          error: 'INSUFFICIENT_BALANCE',
          message: 'Employee does not have enough available days',
          details: {
            requestedDays: dto.requestedDays,
            availableDays: Math.max(0, available),
            pendingDays: Number(balance.pendingDays),
          },
        });
      }

      const nextPending = Number(balance.pendingDays) + dto.requestedDays;
      const updateResult = await balanceRepository.update(
        { id: balance.id, version: balance.version },
        {
          pendingDays: nextPending.toFixed(2),
          version: balance.version + 1,
        },
      );
      if (!updateResult.affected) {
        throw new ConflictException({
          error: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Balance was modified concurrently, please retry',
          details: null,
        });
      }

      const request = requestRepository.create({
        employeeId: dto.employeeId,
        locationId: dto.locationId,
        leaveType: dto.leaveType,
        requestedDays: dto.requestedDays.toFixed(2),
        startDate: dto.startDate,
        endDate: dto.endDate,
        status: RequestStatus.PENDING,
        idempotencyKey: dto.idempotencyKey,
        managerId: dto.managerId ?? null,
        managerNotes: null,
        hcmRequestId: null,
        hcmResponseCode: null,
        hcmErrorMessage: null,
      });
      const saved = await requestRepository.save(request);
      await this.auditService.log('request', saved.id, 'request_created', {
        status: RequestStatus.PENDING,
      });
      return { requestId: saved.id, status: saved.status };
    });
  }

  async findOne(id: string): Promise<TimeOffRequestEntity> {
    const request = await this.requestsRepository.findOne({ where: { id } });
    if (!request) {
      throw new NotFoundException({
        error: 'REQUEST_NOT_FOUND',
        message: 'Request not found',
        details: { requestId: id },
      });
    }
    return request;
  }

  async updateStatus(id: string, dto: UpdateRequestStatusDto) {
    const request = await this.findOne(id);
    if (!this.canTransition(request.status, dto.status)) {
      throw new BadRequestException({
        error: 'INVALID_TRANSITION',
        message: `Cannot transition from ${request.status} to ${dto.status}`,
        details: null,
      });
    }

    if (dto.status === RequestStatus.APPROVED) {
      return this.approveRequest(request);
    }

    if (dto.status === RequestStatus.REJECTED) {
      return this.rejectRequest(request, dto.managerId, dto.managerNotes);
    }

    throw new BadRequestException({
      error: 'INVALID_TRANSITION',
      message: 'Only APPROVED or REJECTED transitions are supported here',
      details: null,
    });
  }

  async cancel(id: string) {
    const request = await this.findOne(id);
    if (request.status !== RequestStatus.PENDING) {
      throw new BadRequestException({
        error: 'INVALID_STATUS_FOR_CANCEL',
        message: 'Only PENDING requests can be cancelled',
        details: null,
      });
    }

    return this.dataSource.transaction(async (manager) => {
      const balanceRepository = manager.getRepository(EmployeeBalanceEntity);
      const requestRepository = manager.getRepository(TimeOffRequestEntity);
      const balance = await balanceRepository.findOne({
        where: {
          employeeId: request.employeeId,
          locationId: request.locationId,
          leaveType: request.leaveType,
        },
      });

      if (!balance) {
        throw new NotFoundException({
          error: 'BALANCE_NOT_FOUND',
          message: 'Balance not found for request dimensions',
          details: null,
        });
      }

      const nextPending = Math.max(
        0,
        Number(balance.pendingDays) - Number(request.requestedDays),
      );
      const updateResult = await balanceRepository.update(
        { id: balance.id, version: balance.version },
        { pendingDays: nextPending.toFixed(2), version: balance.version + 1 },
      );
      if (!updateResult.affected) {
        throw new ConflictException({
          error: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Balance was modified concurrently, please retry',
          details: null,
        });
      }

      request.status = RequestStatus.CANCELLED;
      await requestRepository.save(request);
      await this.auditService.log('request', request.id, 'request_cancelled', {});
      return { requestId: request.id, status: request.status };
    });
  }

  canTransition(from: RequestStatus, to: RequestStatus): boolean {
    if (from !== RequestStatus.PENDING) {
      return false;
    }
    return [
      RequestStatus.APPROVED,
      RequestStatus.REJECTED,
      RequestStatus.CANCELLED,
      RequestStatus.FAILED_SYNC,
      RequestStatus.PENDING_HCM,
    ].includes(to);
  }

  validateDates(startDate: string, endDate: string, requestedDays: number): void {
    if (new Date(endDate) < new Date(startDate)) {
      throw new BadRequestException({
        error: 'INVALID_PAYLOAD',
        message: 'endDate must be greater than or equal to startDate',
        details: null,
      });
    }
    if (requestedDays <= 0) {
      throw new BadRequestException({
        error: 'INVALID_PAYLOAD',
        message: 'requestedDays must be greater than 0',
        details: null,
      });
    }
  }

  private async approveRequest(request: TimeOffRequestEntity) {
    let hcmResult: HcmResponseDto;
    try {
      hcmResult = await this.hcmClientService.submitRequest(
        {
          employeeId: request.employeeId,
          locationId: request.locationId,
          leaveType: request.leaveType,
          requestedDays: Number(request.requestedDays),
          startDate: request.startDate,
          endDate: request.endDate,
          requestedBy: request.managerId ?? undefined,
        },
        request.idempotencyKey,
      );
    } catch (error) {
      if (
        error instanceof HcmTimeoutException ||
        error instanceof HcmUnavailableException
      ) {
        throw new ServiceUnavailableException({
          error: 'HCM_UNAVAILABLE',
          message: 'HCM is not available',
          details: null,
        });
      }
      const axiosError = error as AxiosError<{ availableDays?: number; error?: string }>;
      if (axiosError.response?.status === 422) {
        return this.handleHcmRejection(request, axiosError.response.data?.availableDays);
      }
      throw new ServiceUnavailableException({
        error: 'HCM_UNAVAILABLE',
        message: 'HCM is not available',
        details: null,
      });
    }

    return this.dataSource.transaction(async (manager) => {
      const balanceRepository = manager.getRepository(EmployeeBalanceEntity);
      const requestRepository = manager.getRepository(TimeOffRequestEntity);
      const balance = await balanceRepository.findOne({
        where: {
          employeeId: request.employeeId,
          locationId: request.locationId,
          leaveType: request.leaveType,
        },
      });

      if (!balance) {
        throw new NotFoundException({
          error: 'BALANCE_NOT_FOUND',
          message: 'Balance not found for request dimensions',
          details: null,
        });
      }

      const nextPending = Math.max(
        0,
        Number(balance.pendingDays) - Number(request.requestedDays),
      );
      const updateResult = await balanceRepository.update(
        { id: balance.id, version: balance.version },
        { pendingDays: nextPending.toFixed(2), version: balance.version + 1 },
      );
      if (!updateResult.affected) {
        throw new ConflictException({
          error: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Balance was modified concurrently, please retry',
          details: null,
        });
      }

      request.status = RequestStatus.APPROVED;
      request.hcmRequestId = hcmResult.hcmRequestId;
      request.hcmResponseCode = hcmResult.status;
      request.hcmErrorMessage = null;
      await requestRepository.save(request);
      await this.auditService.log('request', request.id, 'request_approved', {
        hcmRequestId: request.hcmRequestId,
      });
      return request;
    });
  }

  private async handleHcmRejection(
    request: TimeOffRequestEntity,
    availableDays?: number,
  ) {
    const resolvedAvailableDays = await this.dataSource.transaction(async (manager) => {
      const balanceRepository = manager.getRepository(EmployeeBalanceEntity);
      const requestRepository = manager.getRepository(TimeOffRequestEntity);
      const balance = await balanceRepository.findOne({
        where: {
          employeeId: request.employeeId,
          locationId: request.locationId,
          leaveType: request.leaveType,
        },
      });

      if (!balance) {
        throw new NotFoundException({
          error: 'BALANCE_NOT_FOUND',
          message: 'Balance not found for request dimensions',
          details: null,
        });
      }

      const nextPending = Math.max(
        0,
        Number(balance.pendingDays) - Number(request.requestedDays),
      );
      const updateResult = await balanceRepository.update(
        { id: balance.id, version: balance.version },
        { pendingDays: nextPending.toFixed(2), version: balance.version + 1 },
      );
      if (!updateResult.affected) {
        throw new ConflictException({
          error: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Balance was modified concurrently, please retry',
          details: null,
        });
      }

      request.status = RequestStatus.REJECTED;
      request.hcmErrorMessage = 'HCM rejected due to insufficient balance';
      await requestRepository.save(request);
      await this.auditService.log('request', request.id, 'request_rejected', {
        reason: 'HCM_REJECTED',
      });
      return availableDays ?? Number(balance.hcmAvailableDays);
    });

    throw new UnprocessableEntityException({
      error: 'HCM_REJECTED',
      message: 'HCM rejected the approval',
      details: { availableDays: resolvedAvailableDays },
    });
  }

  private async rejectRequest(
    request: TimeOffRequestEntity,
    managerId?: string,
    managerNotes?: string,
  ) {
    return this.dataSource.transaction(async (manager) => {
      const balanceRepository = manager.getRepository(EmployeeBalanceEntity);
      const requestRepository = manager.getRepository(TimeOffRequestEntity);
      const balance = await balanceRepository.findOne({
        where: {
          employeeId: request.employeeId,
          locationId: request.locationId,
          leaveType: request.leaveType,
        },
      });
      if (!balance) {
        throw new NotFoundException({
          error: 'BALANCE_NOT_FOUND',
          message: 'Balance not found for request dimensions',
          details: null,
        });
      }

      const nextPending = Math.max(
        0,
        Number(balance.pendingDays) - Number(request.requestedDays),
      );
      const updateResult = await balanceRepository.update(
        { id: balance.id, version: balance.version },
        { pendingDays: nextPending.toFixed(2), version: balance.version + 1 },
      );
      if (!updateResult.affected) {
        throw new ConflictException({
          error: 'OPTIMISTIC_LOCK_CONFLICT',
          message: 'Balance was modified concurrently, please retry',
          details: null,
        });
      }

      request.status = RequestStatus.REJECTED;
      request.managerId = managerId ?? request.managerId;
      request.managerNotes = managerNotes ?? request.managerNotes;
      await requestRepository.save(request);
      await this.auditService.log('request', request.id, 'request_rejected', {
        managerId: request.managerId,
      });
      return request;
    });
  }
}
