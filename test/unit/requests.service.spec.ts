import { BadRequestException } from '@nestjs/common';
import { RequestsService } from '../../src/requests/requests.service';
import { RequestStatus } from '../../src/common/enums/request-status.enum';
import { HcmTimeoutException } from '../../src/hcm-client/exceptions/hcm-timeout.exception';
import { HcmUnavailableException } from '../../src/hcm-client/exceptions/hcm-unavailable.exception';

describe('RequestsService (unit)', () => {
  let service: RequestsService;
  const requestsRepository = { findOne: jest.fn() };
  const balanceRepository = {
    findOne: jest.fn(),
    update: jest.fn(),
  };
  const requestTxRepository = {
    create: jest.fn((v) => v),
    save: jest.fn(),
  };
  const dataSource = {
    transaction: jest.fn(),
  };
  const hcmClient = {
    submitRequest: jest.fn(),
  };
  const auditService = {
    log: jest.fn(),
  };
  const manager = {
    getRepository: jest.fn((entity: { name: string }) => {
      if (entity.name === 'EmployeeBalanceEntity') {
        return balanceRepository;
      }
      return requestTxRepository;
    }),
  };
  const baseRequest = {
    id: 'req-1',
    employeeId: 'E',
    locationId: 'MX',
    leaveType: 'VACATION',
    requestedDays: '2.00',
    startDate: '2026-06-01',
    endDate: '2026-06-02',
    status: RequestStatus.PENDING,
    idempotencyKey: 'idem',
    managerId: null,
    managerNotes: null,
    hcmRequestId: null,
    hcmResponseCode: null,
    hcmErrorMessage: null,
  };

  beforeEach(() => {
    jest.clearAllMocks();
    dataSource.transaction.mockImplementation(async (cb: (m: unknown) => unknown) =>
      cb(manager),
    );
    requestTxRepository.save.mockImplementation(async (v) => v);
    service = new RequestsService(
      dataSource as never,
      requestsRepository as never,
      hcmClient as never,
      auditService as never,
    );
  });

  it('validateDates throws when endDate < startDate', () => {
    expect(() =>
      service.validateDates('2026-06-10', '2026-06-01', 1),
    ).toThrow(BadRequestException);
  });

  it('validateDates throws when requestedDays <= 0', () => {
    expect(() =>
      service.validateDates('2026-06-01', '2026-06-10', 0),
    ).toThrow(BadRequestException);
  });

  it('canTransition(PENDING, APPROVED) returns true', () => {
    expect(service.canTransition(RequestStatus.PENDING, RequestStatus.APPROVED)).toBe(
      true,
    );
  });

  it('canTransition(PENDING, REJECTED) returns true', () => {
    expect(service.canTransition(RequestStatus.PENDING, RequestStatus.REJECTED)).toBe(
      true,
    );
  });

  it('canTransition(PENDING, CANCELLED) returns true', () => {
    expect(service.canTransition(RequestStatus.PENDING, RequestStatus.CANCELLED)).toBe(
      true,
    );
  });

  it('canTransition(APPROVED, PENDING) returns false', () => {
    expect(service.canTransition(RequestStatus.APPROVED, RequestStatus.PENDING)).toBe(
      false,
    );
  });

  it('canTransition(REJECTED, APPROVED) returns false', () => {
    expect(service.canTransition(RequestStatus.REJECTED, RequestStatus.APPROVED)).toBe(
      false,
    );
  });

  it('canTransition(CANCELLED, PENDING) returns false', () => {
    expect(service.canTransition(RequestStatus.CANCELLED, RequestStatus.PENDING)).toBe(
      false,
    );
  });

  it('canTransition(FAILED_SYNC, APPROVED) returns false', () => {
    expect(service.canTransition(RequestStatus.FAILED_SYNC, RequestStatus.APPROVED)).toBe(
      false,
    );
  });

  it('create throws BAD_REQUEST when dates are invalid', async () => {
    await expect(
      service.create({
        employeeId: 'E',
        locationId: 'MX',
        leaveType: 'VACATION' as never,
        requestedDays: 1,
        startDate: '2026-06-10',
        endDate: '2026-06-01',
        idempotencyKey: 'x',
      }),
    ).rejects.toThrow(BadRequestException);
  });

  it('create throws CONFLICT on duplicate idempotencyKey', async () => {
    requestsRepository.findOne.mockResolvedValue({ id: 'req-1' });
    await expect(
      service.create({
        employeeId: 'E',
        locationId: 'MX',
        leaveType: 'VACATION' as never,
        requestedDays: 1,
        startDate: '2026-06-01',
        endDate: '2026-06-01',
        idempotencyKey: 'dup',
      }),
    ).rejects.toThrow('Duplicate idempotencyKey');
  });

  it('create throws when balance is not found', async () => {
    requestsRepository.findOne.mockResolvedValue(null);
    balanceRepository.findOne.mockResolvedValue(null);
    await expect(
      service.create({
        employeeId: 'E',
        locationId: 'MX',
        leaveType: 'VACATION' as never,
        requestedDays: 1,
        startDate: '2026-06-01',
        endDate: '2026-06-01',
        idempotencyKey: 'new-idem',
      }),
    ).rejects.toThrow('Balance not found for request dimensions');
  });

  it('create throws when balance is insufficient', async () => {
    requestsRepository.findOne.mockResolvedValue(null);
    balanceRepository.findOne.mockResolvedValue({
      id: 'b1',
      version: 1,
      hcmAvailableDays: '2.00',
      pendingDays: '2.00',
    });
    await expect(
      service.create({
        employeeId: 'E',
        locationId: 'MX',
        leaveType: 'VACATION' as never,
        requestedDays: 1,
        startDate: '2026-06-01',
        endDate: '2026-06-01',
        idempotencyKey: 'idem-insufficient',
      }),
    ).rejects.toThrow('Employee does not have enough available days');
  });

  it('create throws optimistic lock conflict when update affected is 0', async () => {
    requestsRepository.findOne.mockResolvedValue(null);
    balanceRepository.findOne.mockResolvedValue({
      id: 'b1',
      version: 1,
      hcmAvailableDays: '5.00',
      pendingDays: '1.00',
    });
    balanceRepository.update.mockResolvedValue({ affected: 0 });
    await expect(
      service.create({
        employeeId: 'E',
        locationId: 'MX',
        leaveType: 'VACATION' as never,
        requestedDays: 1,
        startDate: '2026-06-01',
        endDate: '2026-06-01',
        idempotencyKey: 'idem-lock',
      }),
    ).rejects.toThrow('Balance was modified concurrently, please retry');
  });

  it('findOne throws when request does not exist', async () => {
    requestsRepository.findOne.mockResolvedValue(null);
    await expect(service.findOne('missing')).rejects.toThrow('Request not found');
  });

  it('updateStatus throws invalid transition when request is terminal', async () => {
    const approved = { id: 'r1', status: RequestStatus.APPROVED };
    requestsRepository.findOne.mockResolvedValue(approved);

    await expect(
      service.updateStatus('r1', { status: RequestStatus.REJECTED }),
    ).rejects.toThrow('Cannot transition from APPROVED to REJECTED');
  });

  it('updateStatus throws when status is unsupported', async () => {
    const pending = { id: 'r1', status: RequestStatus.PENDING };
    requestsRepository.findOne.mockResolvedValue(pending);

    await expect(
      service.updateStatus('r1', { status: RequestStatus.CANCELLED }),
    ).rejects.toThrow('Only APPROVED or REJECTED transitions are supported here');
  });

  it('updateStatus APPROVED succeeds and sets approved fields', async () => {
    requestsRepository.findOne.mockResolvedValue({ ...baseRequest });
    hcmClient.submitRequest.mockResolvedValue({
      hcmRequestId: 'HCM-1',
      status: 'APPROVED',
      processedAt: new Date().toISOString(),
    });
    balanceRepository.findOne.mockResolvedValue({
      id: 'b1',
      version: 1,
      pendingDays: '2.00',
      hcmAvailableDays: '10.00',
    });
    balanceRepository.update.mockResolvedValue({ affected: 1 });

    const result = await service.updateStatus('req-1', {
      status: RequestStatus.APPROVED,
    });
    if (!result) {
      throw new Error('Expected approved request result');
    }
    expect(result.status).toBe(RequestStatus.APPROVED);
    expect(result.hcmRequestId).toBe('HCM-1');
  });

  it('updateStatus APPROVED throws 503 on HCM timeout', async () => {
    requestsRepository.findOne.mockResolvedValue({ ...baseRequest });
    hcmClient.submitRequest.mockRejectedValue(new HcmTimeoutException());
    await expect(
      service.updateStatus('req-1', { status: RequestStatus.APPROVED }),
    ).rejects.toThrow('HCM is not available');
  });

  it('updateStatus APPROVED throws 503 on HCM unavailable', async () => {
    requestsRepository.findOne.mockResolvedValue({ ...baseRequest });
    hcmClient.submitRequest.mockRejectedValue(new HcmUnavailableException());
    await expect(
      service.updateStatus('req-1', { status: RequestStatus.APPROVED }),
    ).rejects.toThrow('HCM is not available');
  });

  it('updateStatus APPROVED handles HCM 422 and rejects request', async () => {
    requestsRepository.findOne.mockResolvedValue({ ...baseRequest });
    hcmClient.submitRequest.mockRejectedValue({
      response: { status: 422, data: { availableDays: 1.5 } },
    });
    balanceRepository.findOne.mockResolvedValue({
      id: 'b1',
      version: 1,
      pendingDays: '2.00',
      hcmAvailableDays: '10.00',
    });
    balanceRepository.update.mockResolvedValue({ affected: 1 });
    await expect(
      service.updateStatus('req-1', { status: RequestStatus.APPROVED }),
    ).rejects.toThrow('HCM rejected the approval');
  });

  it('updateStatus APPROVED throws 503 on unexpected Axios/server error', async () => {
    requestsRepository.findOne.mockResolvedValue({ ...baseRequest });
    hcmClient.submitRequest.mockRejectedValue({
      response: { status: 500, data: {} },
    });
    await expect(
      service.updateStatus('req-1', { status: RequestStatus.APPROVED }),
    ).rejects.toThrow('HCM is not available');
  });

  it('updateStatus REJECTED keeps previous managerId when undefined', async () => {
    requestsRepository.findOne.mockResolvedValue({
      ...baseRequest,
      managerId: 'KEEP-ME',
    });
    balanceRepository.findOne.mockResolvedValue({
      id: 'b1',
      version: 1,
      pendingDays: '2.00',
      hcmAvailableDays: '10.00',
    });
    balanceRepository.update.mockResolvedValue({ affected: 1 });

    const result = await service.updateStatus('req-1', {
      status: RequestStatus.REJECTED,
      managerNotes: 'note-a',
    });
    if (!result) {
      throw new Error('Expected rejected request result');
    }

    expect(result.managerId).toBe('KEEP-ME');
    expect(result.managerNotes).toBe('note-a');
  });

  it('updateStatus REJECTED updates managerNotes when provided', async () => {
    requestsRepository.findOne.mockResolvedValue({ ...baseRequest });
    balanceRepository.findOne.mockResolvedValue({
      id: 'b1',
      version: 1,
      pendingDays: '2.00',
      hcmAvailableDays: '10.00',
    });
    balanceRepository.update.mockResolvedValue({ affected: 1 });

    const result = await service.updateStatus('req-1', {
      status: RequestStatus.REJECTED,
      managerId: 'M2',
      managerNotes: 'updated-note',
    });
    if (!result) {
      throw new Error('Expected rejected request result');
    }

    expect(result.managerId).toBe('M2');
    expect(result.managerNotes).toBe('updated-note');
  });

  it('cancel throws INVALID_STATUS_FOR_CANCEL when request is not pending', async () => {
    const approved = { id: 'r1', status: RequestStatus.APPROVED };
    requestsRepository.findOne.mockResolvedValue(approved);

    await expect(service.cancel('r1')).rejects.toThrow(
      'Only PENDING requests can be cancelled',
    );
  });

  it('cancel succeeds for pending request', async () => {
    requestsRepository.findOne.mockResolvedValue({ ...baseRequest, status: RequestStatus.PENDING });
    balanceRepository.findOne.mockResolvedValue({
      id: 'b1',
      version: 1,
      pendingDays: '2.00',
      hcmAvailableDays: '10.00',
    });
    balanceRepository.update.mockResolvedValue({ affected: 1 });
    const result = await service.cancel('req-1');
    expect(result.status).toBe(RequestStatus.CANCELLED);
  });

  it('cancel throws when balance is not found', async () => {
    requestsRepository.findOne.mockResolvedValue({ ...baseRequest, status: RequestStatus.PENDING });
    balanceRepository.findOne.mockResolvedValue(null);
    await expect(service.cancel('req-1')).rejects.toThrow(
      'Balance not found for request dimensions',
    );
  });

  it('cancel throws optimistic lock conflict when affected is 0', async () => {
    requestsRepository.findOne.mockResolvedValue({ ...baseRequest, status: RequestStatus.PENDING });
    balanceRepository.findOne.mockResolvedValue({
      id: 'b1',
      version: 1,
      pendingDays: '2.00',
      hcmAvailableDays: '10.00',
    });
    balanceRepository.update.mockResolvedValue({ affected: 0 });
    await expect(service.cancel('req-1')).rejects.toThrow(
      'Balance was modified concurrently, please retry',
    );
  });
});
