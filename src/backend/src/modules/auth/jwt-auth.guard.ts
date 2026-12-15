import { Inject, Injectable, SetMetadata, type ExecutionContext } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { AuthGuard } from "@nestjs/passport";
import type { Request } from "express";

const PUBLIC_READ = "publicRead";

/**
 * Route đọc mở cho người chưa đăng nhập: không gửi token thì vẫn vào, `request.user` để trống và
 * service tự quyết (chỉ gia phả công khai mới xem được). Có gửi token thì kiểm tra như thường,
 * token hết hạn vẫn trả 401 để trình duyệt làm mới phiên.
 */
export const PublicRead = () => SetMetadata(PUBLIC_READ, true);

@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {
  constructor(@Inject(Reflector) private readonly reflector: Reflector) {
    super();
  }

  override canActivate(context: ExecutionContext) {
    const publicRead = this.reflector.getAllAndOverride<boolean>(PUBLIC_READ, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (publicRead) {
      const request = context.switchToHttp().getRequest<Request>();
      if (!request.headers.authorization) return true;
    }
    return super.canActivate(context);
  }
}

/** Người gọi route `@PublicRead()`: null khi chưa đăng nhập. */
export const viewerId = (request: Request & { user?: { userId: string } }) =>
  request.user?.userId ?? null;
