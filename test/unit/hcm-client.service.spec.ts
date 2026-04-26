import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { of, throwError } from 'rxjs';
import { AxiosError } from 'axios';
import * as crypto from 'crypto';
import { HcmClientService } from '../../src/hcm-client/hcm-client.service';
import { HcmTimeoutException } from '../../src/hcm-client/exceptions/hcm-timeout.exception';

describe('HcmClientService (unit)', () => {
  const mockHttpService = {
    get: jest.fn(),
    post: jest.fn(),
  };
  const mockConfigService = {
    get: jest.fn((key: string, defaultValue: unknown) => {
      const map: Record<string, unknown> = {
        'hcm.baseUrl': 'http://localhost:3001',
        'hcm.authToken': 'token',
        'hcm.timeoutMs': 3000,
        'hcm.maxRetries': 3,
        'hcm.webhookSecret': 'secret',
      };
      return map[key] ?? defaultValue;
    }),
  } as unknown as ConfigService;
  let service: HcmClientService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new HcmClientService(mockHttpService as never, mockConfigService);
  });

  it('verifyWebhookSignature returns true for valid signature', () => {
    const body = JSON.stringify({ foo: 'bar' });
    const signature = crypto
      .createHmac('sha256', 'secret')
      .update(body)
      .digest('hex');

    expect(service.verifyWebhookSignature(body, signature)).toBe(true);
  });

  it('verifyWebhookSignature returns false for invalid signature', () => {
    const body = JSON.stringify({ foo: 'bar' });
    expect(service.verifyWebhookSignature(body, 'invalid')).toBe(false);
  });

  it('getBalance throws HcmTimeoutException on axios timeout', async () => {
    const timeoutError = new AxiosError('timeout');
    timeoutError.code = 'ECONNABORTED';
    mockHttpService.get.mockReturnValue(throwError(() => timeoutError));

    await expect(
      service.getBalance('EMP001', 'MX', 'VACATION'),
    ).rejects.toBeInstanceOf(HcmTimeoutException);
  });

  it('getBalance sends Authorization header with configured token', async () => {
    mockHttpService.get.mockReturnValue(
      of({
        data: {
          employeeId: 'EMP001',
          locationId: 'MX',
          leaveType: 'VACATION',
          availableDays: 8.5,
          totalAssigned: 15,
          usedDays: 6.5,
          asOf: new Date().toISOString(),
        },
      }),
    );

    await service.getBalance('EMP001', 'MX', 'VACATION');

    expect(mockHttpService.get).toHaveBeenCalledWith(
      'http://localhost:3001/hcm/balance',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer token',
        }),
      }),
    );
  });

  it('logs warning and uses local token when HCM_AUTH_TOKEN is missing', async () => {
    const loggerWarnSpy = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);

    const cfgNoToken = {
      get: jest.fn((key: string, defaultValue: unknown) => {
        const map: Record<string, unknown> = {
          'hcm.baseUrl': 'http://localhost:3001',
          'hcm.authToken': '',
          'hcm.timeoutMs': 3000,
          'hcm.maxRetries': 3,
          'hcm.webhookSecret': 'secret',
        };
        return map[key] ?? defaultValue;
      }),
    } as unknown as ConfigService;

    const localService = new HcmClientService(mockHttpService as never, cfgNoToken);
    mockHttpService.get.mockReturnValue(
      of({
        data: {
          employeeId: 'EMP001',
          locationId: 'MX',
          leaveType: 'VACATION',
          availableDays: 8.5,
          totalAssigned: 15,
          usedDays: 6.5,
          asOf: new Date().toISOString(),
        },
      }),
    );
    await localService.getBalance('EMP001', 'MX', 'VACATION');

    expect(mockHttpService.get).toHaveBeenCalledWith(
      'http://localhost:3001/hcm/balance',
      expect.objectContaining({
        headers: expect.objectContaining({
          Authorization: 'Bearer local-dev-token',
        }),
      }),
    );

    expect(loggerWarnSpy).toHaveBeenCalled();
    loggerWarnSpy.mockRestore();
  });

  it('submitRequest retries 3 times before throwing exception', async () => {
    const timeoutError = new AxiosError('timeout');
    timeoutError.code = 'ECONNABORTED';
    mockHttpService.post.mockReturnValue(throwError(() => timeoutError));

    const sleepSpy = jest
      .spyOn(HcmClientService.prototype as never, 'sleep')
      .mockResolvedValue(undefined as never);

    await expect(
      service.submitRequest(
        {
          employeeId: 'EMP001',
          locationId: 'MX',
          leaveType: 'VACATION',
          requestedDays: 2,
          startDate: '2026-06-01',
          endDate: '2026-06-02',
        },
        'idem-key',
      ),
    ).rejects.toBeInstanceOf(HcmTimeoutException);

    expect(mockHttpService.post).toHaveBeenCalledTimes(3);
    expect(sleepSpy).toHaveBeenCalledTimes(2);
    sleepSpy.mockRestore();
  });

  it('submitRequest returns response without retry on success', async () => {
    mockHttpService.post.mockReturnValue(
      of({
        data: {
          hcmRequestId: 'HCM-1',
          status: 'APPROVED',
          processedAt: new Date().toISOString(),
        },
      }),
    );

    const response = await service.submitRequest(
      {
        employeeId: 'EMP001',
        locationId: 'MX',
        leaveType: 'VACATION',
        requestedDays: 1,
        startDate: '2026-06-01',
        endDate: '2026-06-01',
      },
      'k',
    );

    expect(response.hcmRequestId).toBe('HCM-1');
    expect(mockHttpService.post).toHaveBeenCalledTimes(1);
  });
});
