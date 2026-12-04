import { createParamDecorator, ExecutionContext } from "@nestjs/common";
export const CurrentEmployee = createParamDecorator((field: string | undefined, context: ExecutionContext) => {
  const request = context.switchToHttp().getRequest();
  return field ? request.user?.[field] : request.user;
});
