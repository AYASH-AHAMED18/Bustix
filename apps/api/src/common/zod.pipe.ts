import { Injectable, PipeTransform } from '@nestjs/common';
import { z, ZodTypeAny } from 'zod';
import { AppError, zodErrorDetails } from './http';

type Source = 'body' | 'query' | 'params';

@Injectable()
export class ZodValidationPipe<T extends ZodTypeAny> implements PipeTransform {
  constructor(
    private readonly schema: T,
    private readonly source: Source = 'body',
  ) {}

  transform(value: unknown): z.infer<T> {
    const input = value ?? {};
    const result = this.schema.safeParse(input);
    if (!result.success) {
      throw new AppError('VALIDATION_ERROR', 'Validation failed', 400, zodErrorDetails(result.error));
    }
    return result.data;
  }
}

export function zbody<T extends ZodTypeAny>(schema: T): ZodValidationPipe<T> {
  return new ZodValidationPipe(schema, 'body');
}

export function zquery<T extends ZodTypeAny>(schema: T): ZodValidationPipe<T> {
  return new ZodValidationPipe(schema, 'query');
}

export function zparams<T extends ZodTypeAny>(schema: T): ZodValidationPipe<T> {
  return new ZodValidationPipe(schema, 'params');
}
