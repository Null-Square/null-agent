import type { Response } from 'express';
import { z, type ZodError, type ZodIssueOptionalMessage } from 'zod';
import { ERROR_CODES } from '@null-ai/contracts';

import { AppError } from '@/domains/agent-brain/domain/errors';

import { sendApiError } from './apiError';

/**
 * The first thing wrong with a request, in words.
 *
 * A schema that says it in a sentence ("Write at least 10 characters.") is quoted as it is. Zod's
 * own messages ("Required", "Invalid uuid") say nothing without the name of the field.
 */
export const describeInvalidRequest = (error: ZodError): string => {
  const issue = error.issues[0];
  if (!issue) return 'The request is not valid.';
  if (issue.code === 'unrecognized_keys') {
    return `Unknown ${issue.keys.length === 1 ? 'field' : 'fields'}: ${issue.keys.join(', ')}`;
  }

  const field = issue.path.join('.');
  const stock = z.defaultErrorMap(issue as ZodIssueOptionalMessage, { data: undefined, defaultError: '' }).message;
  return field && issue.message === stock ? `${field}: ${issue.message}` : issue.message;
};

/** For a service that checks what it was handed itself: the value, or a refusal that says what is wrong. */
export const parseInput = <T>(schema: z.ZodType<T, z.ZodTypeDef, unknown>, input: unknown): T => {
  const parsed = schema.safeParse(input);
  if (parsed.success) return parsed.data;
  throw new AppError(ERROR_CODES.VALIDATION_INVALID_FORMAT, describeInvalidRequest(parsed.error), {
    cause: parsed.error,
    context: { issues: parsed.error.flatten() },
  });
};

/** Answers a request that does not have the shape its route asks for. */
export const sendInvalidRequest = (res: Response, error: ZodError): Response =>
  sendApiError(res, {
    code: ERROR_CODES.VALIDATION_INVALID_FORMAT,
    message: describeInvalidRequest(error),
    context: { issues: error.flatten() },
  });
