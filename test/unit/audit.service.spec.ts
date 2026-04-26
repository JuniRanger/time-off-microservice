import { Logger } from '@nestjs/common';
import { AuditService } from '../../src/audit/audit.service';

describe('AuditService (unit)', () => {
  const auditRepository = {
    insert: jest.fn(),
  };
  let service: AuditService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new AuditService(auditRepository as never);
  });

  it('log inserts audit event with metadata', async () => {
    await service.log('request', 'req-1', 'request_created', { foo: 'bar' });

    expect(auditRepository.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        entityType: 'request',
        entityId: 'req-1',
        eventType: 'request_created',
        metadata: JSON.stringify({ foo: 'bar' }),
      }),
    );
  });

  it('log inserts empty metadata when metadata is missing', async () => {
    await service.log('request', 'req-2', 'request_created');

    expect(auditRepository.insert).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: JSON.stringify({}),
      }),
    );
  });

  it('log rethrows and logs when insert fails', async () => {
    const errorSpy = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    auditRepository.insert.mockRejectedValueOnce(new Error('insert-failed'));

    await expect(
      service.log('request', 'req-3', 'request_created', { a: 1 }),
    ).rejects.toThrow('insert-failed');

    expect(errorSpy).toHaveBeenCalledWith(
      'Failed to insert audit event',
      expect.any(Error),
    );
  });
});
