import { BadRequestException, type PipeTransform } from '@nestjs/common';
import type { ValidationIssue } from '@budget-plan/shared';
import type { z } from 'zod';

/**
 * Validates a request body against a zod schema. The same schemas run in the browser, so a
 * failure here means a client skipped them; the issues still name each field for the form.
 */
export class ZodValidationPipe<Schema extends z.ZodType> implements PipeTransform<
  unknown,
  z.infer<Schema>
> {
  constructor(private readonly schema: Schema) {}

  transform(value: unknown): z.infer<Schema> {
    const result = this.schema.safeParse(value);
    if (result.success) return result.data;

    const issues: ValidationIssue[] = result.error.issues.map((issue) => ({
      path: issue.path.join('.'),
      message: issue.message,
    }));
    throw new BadRequestException({
      code: 'VALIDATION_ERROR',
      message: 'Some of the values need another look.',
      issues,
    });
  }
}
