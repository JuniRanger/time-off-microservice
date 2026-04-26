import { ServiceUnavailableException } from '@nestjs/common';

export class HcmTimeoutException extends ServiceUnavailableException {
  constructor(message = 'HCM request timed out') {
    super({
      error: 'HCM_UNAVAILABLE',
      message,
      details: null,
    });
  }
}
