import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from "@nestjs/common";
import type { Response } from "express";

@Catch()
export class ApiExceptionFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const status = exception instanceof HttpException ? exception.getStatus() : HttpStatus.INTERNAL_SERVER_ERROR;
    const body = exception instanceof HttpException ? exception.getResponse() : undefined;
    const message = typeof body === "string"
      ? body
      : body && typeof body === "object" && "message" in body
        ? Array.isArray((body as { message?: unknown }).message)
          ? "Request validation failed."
          : String((body as { message?: unknown }).message)
        : status === HttpStatus.INTERNAL_SERVER_ERROR
          ? "An unexpected error occurred."
          : "The request could not be completed.";
    const code = body && typeof body === "object" && "code" in body
      ? String((body as { code: unknown }).code)
      : `HTTP_${status}`;

    response.status(status).json({
      error: { statusCode: status, code, message },
    });
  }
}

export function data<T>(value: T): { data: T } {
  return { data: value };
}
