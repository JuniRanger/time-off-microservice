import {
  Body,
  Controller,
  Get,
  Headers,
  HttpException,
  HttpStatus,
  Post,
  Query,
} from '@nestjs/common';
import { MockHcmService } from './mock-hcm.service';

@Controller('hcm')
export class MockHcmController {
  constructor(private readonly mockHcmService: MockHcmService) {}

  private validateAuthorization(authHeader?: string): void {
    const configuredToken = process.env.HCM_AUTH_TOKEN ?? '';
    if (!configuredToken) {
      // Local/mock fallback mode: auth enforcement disabled when token is absent.
      return;
    }

    const expectedHeader = `Bearer ${configuredToken}`;
    if (!authHeader || authHeader !== expectedHeader) {
      throw new HttpException(
        {
          statusCode: 401,
          error: 'UNAUTHORIZED_SERVICE',
          message: 'Missing or invalid service token',
          details: null,
        },
        HttpStatus.UNAUTHORIZED,
      );
    }
  }

  @Get('balance')
  async getBalance(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-mock-scenario') headerScenario: string | undefined,
    @Query('employeeId') employeeId: string,
    @Query('locationId') locationId: string,
    @Query('leaveType') leaveType: string,
  ) {
    this.validateAuthorization(authorization);
    const scenario = headerScenario ?? this.mockHcmService.getScenario();
    if (scenario === 'timeout') {
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
    if (scenario === 'server_error') {
      throw new HttpException('Service unavailable', HttpStatus.SERVICE_UNAVAILABLE);
    }
    if (scenario === 'not_found') {
      throw new HttpException('Not found', HttpStatus.NOT_FOUND);
    }
    return {
      employeeId,
      locationId,
      leaveType,
      availableDays: 8.5,
      totalAssigned: 15,
      usedDays: 6.5,
      asOf: new Date().toISOString(),
    };
  }

  @Post('time-off')
  postTimeOff(
    @Headers('authorization') authorization: string | undefined,
    @Headers('x-mock-scenario') headerScenario: string | undefined,
    @Body() body: { idempotencyKey: string },
  ) {
    this.validateAuthorization(authorization);
    const scenario = headerScenario ?? this.mockHcmService.getScenario();
    if (scenario === 'insufficient_balance') {
      throw new HttpException(
        { error: 'INSUFFICIENT_BALANCE', availableDays: 1.5 },
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }
    if (scenario === 'invalid_dimensions') {
      throw new HttpException(
        { error: 'INVALID_DIMENSIONS' },
        HttpStatus.BAD_REQUEST,
      );
    }
    if (scenario === 'server_error') {
      throw new HttpException(
        { error: 'SERVER_ERROR' },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
    if (scenario === 'idempotent') {
      return {
        hcmRequestId: 'HCM-9981',
        status: 'APPROVED',
        idempotent: true,
        processedAt: new Date().toISOString(),
      };
    }

    const attempt = this.mockHcmService.countAttempt(body.idempotencyKey);
    if (scenario === 'retry_success_second' && attempt === 1) {
      throw new HttpException(
        { error: 'SERVER_ERROR' },
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    return {
      hcmRequestId: `HCM-${attempt}`,
      status: 'APPROVED',
      remainingDays: 6.5,
      processedAt: new Date().toISOString(),
    };
  }
}
