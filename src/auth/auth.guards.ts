import {
  CanActivate, ExecutionContext, ForbiddenException, Injectable, SetMetadata,
  UnauthorizedException, createParamDecorator,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { JwtService } from '@nestjs/jwt';
import { PrismaService } from '../prisma/prisma.service';
import { AdminCtx } from '../common/audit.service';

export const ROLES_KEY = 'roles';
export const Roles = (...roles: ('SUPER_ADMIN' | 'ADMIN')[]) => SetMetadata(ROLES_KEY, roles);

export const CurrentAdmin = createParamDecorator((_d, ctx: ExecutionContext): AdminCtx =>
  ctx.switchToHttp().getRequest().admin);

@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(private jwt: JwtService, private prisma: PrismaService) {}

  async canActivate(ctx: ExecutionContext) {
    const req = ctx.switchToHttp().getRequest();
    const header: string | undefined = req.headers.authorization;
    if (!header?.startsWith('Bearer ')) throw new UnauthorizedException('Authentication required.');
    try {
      const payload = await this.jwt.verifyAsync(header.slice(7));
      const admin = await this.prisma.admin.findUnique({ where: { id: payload.sub } });
      if (!admin || !admin.isActive) throw new Error('inactive');
      req.admin = { id: admin.id, fullName: admin.fullName, email: admin.email, role: admin.role };
      return true;
    } catch {
      throw new UnauthorizedException('Your session is invalid or has expired. Please sign in again.');
    }
  }
}

@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private reflector: Reflector) {}
  canActivate(ctx: ExecutionContext) {
    const roles = this.reflector.getAllAndOverride<string[]>(ROLES_KEY, [ctx.getHandler(), ctx.getClass()]);
    if (!roles?.length) return true;
    const admin: AdminCtx = ctx.switchToHttp().getRequest().admin;
    if (!admin || !roles.includes(admin.role)) {
      throw new ForbiddenException('You do not have permission to perform this action.');
    }
    return true;
  }
}
