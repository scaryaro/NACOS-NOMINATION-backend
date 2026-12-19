import { Global, Injectable, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

export interface AdminCtx {
  id: number;
  fullName: string;
  email: string;
  role: 'SUPER_ADMIN' | 'ADMIN';
}

@Injectable()
export class AuditService {
  constructor(private prisma: PrismaService) {}

  log(admin: { id: number; fullName: string } | null, action: string, description: string) {
    return this.prisma.auditLog
      .create({ data: { adminId: admin?.id ?? null, adminName: admin?.fullName ?? 'System', action, description } })
      .catch(() => undefined); // auditing must never break the user's request
  }
}

@Global()
@Module({ providers: [AuditService], exports: [AuditService] })
export class CommonModule {}
