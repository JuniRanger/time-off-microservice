import { ServiceUnavailableException } from '@nestjs/common';

export class HcmUnavailableException extends ServiceUnavailableException {
  constructor(message = 'HCM is unavailable') {
    super({
      error: 'HCM_UNAVAILABLE',
      message,
      details: null,
    });
  }
}
