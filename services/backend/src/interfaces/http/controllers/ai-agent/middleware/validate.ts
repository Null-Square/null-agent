import { ZodError, type ZodTypeAny } from 'zod';
import type { RequestHandler } from 'express';
import { AppError, describeInvalidRequest, ERROR_CODES } from '@/shared/errors';

type Schema = ZodTypeAny | undefined;

export const validate = ({
  body,
  params,
  query,
}: {
  body?: Schema;
  params?: Schema;
  query?: Schema;
}): RequestHandler => {
  return (req, _res, next) => {
    try {
      if (params) req.params = params.parse(req.params);
      if (query) req.query = query.parse(req.query);
      if (body) req.body = body.parse(req.body);
      next();
    } catch (error) {
      if (!(error instanceof ZodError)) return next(error);
      next(
        new AppError(ERROR_CODES.VALIDATION_INVALID_FORMAT, describeInvalidRequest(error), {
          cause: error,
          context: { issues: error.flatten() },
        }),
      );
    }
  };
};

