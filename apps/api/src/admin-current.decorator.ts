import { createParamDecorator, ExecutionContext } from "@nestjs/common";
import type { AdminClaims } from "./admin-auth.guard.js";

export const CurrentAdmin = createParamDecorator((_data: unknown, context: ExecutionContext): AdminClaims => {
  const request = context.switchToHttp().getRequest<{ admin: AdminClaims }>();
  return request.admin;
});
