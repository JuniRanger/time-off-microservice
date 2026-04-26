import { BadRequestException } from '@nestjs/common';
import { HttpExceptionFilter } from '../../src/common/filters/http-exception.filter';

describe('HttpExceptionFilter (unit)', () => {
  it('formats error payload with required fields', () => {
    const filter = new HttpExceptionFilter();
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({ url: '/x' }),
      }),
    } as never;

    filter.catch(
      new BadRequestException({
        error: 'INVALID_PAYLOAD',
        message: 'Bad input',
        details: { foo: 1 },
      }),
      host,
    );

    expect(status).toHaveBeenCalledWith(400);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 400,
        error: 'INVALID_PAYLOAD',
        message: 'Bad input',
        path: '/x',
      }),
    );
  });

  it('formats unknown errors as INTERNAL_ERROR', () => {
    const filter = new HttpExceptionFilter();
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({ url: '/unknown' }),
      }),
    } as never;

    filter.catch(new Error('boom'), host);

    expect(status).toHaveBeenCalledWith(500);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        error: 'INTERNAL_ERROR',
        message: 'Internal server error',
        path: '/unknown',
      }),
    );
  });

  it('joins array validation messages', () => {
    const filter = new HttpExceptionFilter();
    const json = jest.fn();
    const status = jest.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({ url: '/validation' }),
      }),
    } as never;

    filter.catch(
      new BadRequestException({
        error: 'INVALID_PAYLOAD',
        message: ['a', 'b'],
        details: null,
      }),
      host,
    );

    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'a, b',
      }),
    );
  });
});
