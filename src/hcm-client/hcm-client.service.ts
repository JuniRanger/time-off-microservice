import { HttpService } from '@nestjs/axios';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AxiosError } from 'axios';
import * as crypto from 'crypto';
import { lastValueFrom } from 'rxjs';
import { HcmBalanceDto } from './dto/hcm-balance.dto';
import { HcmRequestDto } from './dto/hcm-request.dto';
import { HcmResponseDto } from './dto/hcm-response.dto';
import { HcmTimeoutException } from './exceptions/hcm-timeout.exception';
import { HcmUnavailableException } from './exceptions/hcm-unavailable.exception';

@Injectable()
export class HcmClientService {
  private readonly logger = new Logger(HcmClientService.name);
  private readonly baseUrl: string;
  private readonly authToken: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;
  private readonly webhookSecret: string;
  private readonly isLocalMockMode: boolean;

  constructor(
    private readonly httpService: HttpService,
    private readonly configService: ConfigService,
  ) {
    this.baseUrl = this.configService.get<string>('hcm.baseUrl', '');
    this.authToken = this.configService.get<string>('hcm.authToken', '');
    this.timeoutMs = this.configService.get<number>('hcm.timeoutMs', 3000);
    this.maxRetries = this.configService.get<number>('hcm.maxRetries', 3);
    this.webhookSecret = this.configService.get<string>('hcm.webhookSecret', '');
    this.isLocalMockMode = this.baseUrl.includes('localhost') || this.baseUrl.includes('127.0.0.1');

    if (!this.authToken) {
      this.logger.warn(
        'HCM_AUTH_TOKEN is missing. Running without real service-to-service auth token; this is only acceptable for local/mock scenarios.',
      );
    }
  }

  async getBalance(
    employeeId: string,
    locationId: string,
    leaveType: string,
  ): Promise<HcmBalanceDto> {
    try {
      const request$ = this.httpService.get<HcmBalanceDto>(
        `${this.baseUrl}/hcm/balance`,
        {
          params: { employeeId, locationId, leaveType },
          timeout: this.timeoutMs,
          headers: {
            Authorization: `Bearer ${this.getAuthTokenForRequest()}`,
            'X-Client-Id': 'readyon-timeoff-service',
          },
        },
      );
      const response = await lastValueFrom(request$);
      return response.data;
    } catch (error) {
      const axiosError = error as AxiosError;
      if (axiosError.code === 'ECONNABORTED') {
        throw new HcmTimeoutException();
      }
      throw new HcmUnavailableException();
    }
  }

  async submitRequest(
    payload: HcmRequestDto,
    idempotencyKey: string,
  ): Promise<HcmResponseDto> {
    const backoffMs = [1000, 3000, 9000];
    let lastError: unknown = null;

    for (let attempt = 1; attempt <= this.maxRetries; attempt += 1) {
      try {
        const request$ = this.httpService.post<HcmResponseDto>(
          `${this.baseUrl}/hcm/time-off`,
          { ...payload, idempotencyKey },
          {
            timeout: this.timeoutMs,
            headers: {
              Authorization: `Bearer ${this.getAuthTokenForRequest()}`,
              'X-Client-Id': 'readyon-timeoff-service',
            },
          },
        );
        const response = await lastValueFrom(request$);
        return response.data;
      } catch (error) {
        lastError = error;
        const axiosError = error as AxiosError;
        const status = axiosError.response?.status;

        if (status === 400 || status === 409 || status === 422) {
          throw error;
        }

        if (attempt < this.maxRetries) {
          await this.sleep(backoffMs[Math.min(attempt - 1, backoffMs.length - 1)]);
          continue;
        }
      }
    }

    if ((lastError as AxiosError | null)?.code === 'ECONNABORTED') {
      throw new HcmTimeoutException();
    }
    this.logger.error('submitRequest failed after retries', lastError as Error);
    throw new HcmUnavailableException();
  }

  verifyWebhookSignature(body: string, signature: string): boolean {
    if (!signature || !this.webhookSecret) {
      return false;
    }
    const expectedSig = crypto
      .createHmac('sha256', this.webhookSecret)
      .update(body)
      .digest('hex');

    const receivedBuffer = Buffer.from(signature, 'utf8');
    const expectedBuffer = Buffer.from(expectedSig, 'utf8');
    if (receivedBuffer.length !== expectedBuffer.length) {
      return false;
    }
    return crypto.timingSafeEqual(receivedBuffer, expectedBuffer);
  }

  private async sleep(ms: number): Promise<void> {
    await new Promise<void>((resolve) => {
      setTimeout(() => resolve(), ms);
    });
  }

  private getAuthTokenForRequest(): string {
    if (this.authToken) {
      return this.authToken;
    }
    if (this.isLocalMockMode) {
      return 'local-dev-token';
    }
    return '';
  }
}
