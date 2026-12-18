import { createParamDecorator, ExecutionContext } from "@nestjs/common";

export interface UserClaims {
  sub: string;
  sid: string;
  typ: "user";
}

export const CurrentUser = createParamDecorator(
  (_data: unknown, context: ExecutionContext): UserClaims =>
    context.switchToHttp().getRequest<{ user: UserClaims }>().user,
);
