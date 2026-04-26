import { SyncController } from '../../src/sync/sync.controller';

describe('SyncController (unit)', () => {
  const syncService = {
    processBatch: jest.fn(),
    processWebhook: jest.fn(),
    processRealtimeSync: jest.fn(),
  };
  let controller: SyncController;

  beforeEach(() => {
    jest.clearAllMocks();
    controller = new SyncController(syncService as never);
  });

  it('processBatch delegates payload to sync service', async () => {
    syncService.processBatch.mockResolvedValue({ status: 'SUCCESS' });
    const dto = { batchId: 'b1', generatedAt: new Date().toISOString(), records: [] };

    await controller.processBatch(dto as never);

    expect(syncService.processBatch).toHaveBeenCalledWith(dto);
  });

  it('processWebhook uses rawBody when available', async () => {
    const dto = { eventId: 'evt-1' };
    const req = { rawBody: Buffer.from('{"x":1}') };

    await controller.processWebhook(dto as never, 'sig', req as never);

    expect(syncService.processWebhook).toHaveBeenCalledWith(dto, 'sig', '{"x":1}');
  });

  it('processWebhook falls back to JSON string when rawBody is missing', async () => {
    const dto = { eventId: 'evt-2', value: 1 };
    const req = {};

    await controller.processWebhook(dto as never, 'sig-2', req as never);

    expect(syncService.processWebhook).toHaveBeenCalledWith(
      dto,
      'sig-2',
      JSON.stringify(dto),
    );
  });

  it('processRealtimeSync delegates dimensions to sync service', async () => {
    const dto = { employeeId: 'EMP1', locationId: 'MX', leaveType: 'VACATION' };

    await controller.processRealtimeSync(dto as never);

    expect(syncService.processRealtimeSync).toHaveBeenCalledWith(
      'EMP1',
      'MX',
      'VACATION',
    );
  });
});
