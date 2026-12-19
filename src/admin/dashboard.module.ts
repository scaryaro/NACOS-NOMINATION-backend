import { Controller, Get, Injectable, Module, Query, UseGuards } from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { JwtAuthGuard, RolesGuard } from '../auth/auth.guards';
import { checkEligibility } from '../common/utils';

class LogQuery {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page?: number;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit?: number;
}

@Injectable()
export class DashboardService {
  constructor(private prisma: PrismaService) {}

  async overview() {
    const [apps, positions, activePositions, recent, byLevelRaw, activity] = await Promise.all([
      this.prisma.application.findMany({
        select: { status: true, cgpa: true, submittedAt: true, positionId: true, candidate: { select: { level: true } }, position: { select: { requiredLevel: true, minimumCGPA: true } } },
      }),
      this.prisma.position.findMany({ select: { id: true, name: true } }),
      this.prisma.position.count({ where: { isActive: true } }),
      this.prisma.application.findMany({
        take: 8, orderBy: { submittedAt: 'desc' },
        include: { candidate: true, position: true },
      }),
      this.prisma.candidate.groupBy({ by: ['level'], _count: { _all: true }, orderBy: { level: 'asc' } }),
      this.prisma.auditLog.findMany({ take: 10, orderBy: { createdAt: 'desc' } }),
    ]);

    const count = (s: string) => apps.filter((a) => a.status === s).length;
    const eligible = apps.filter((a) => checkEligibility(a.candidate.level, a.cgpa.toString(), a.position).eligible).length;

    // 14-day trend
    const days: { date: string; count: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(); d.setUTCHours(0, 0, 0, 0); d.setUTCDate(d.getUTCDate() - i);
      days.push({ date: d.toISOString().slice(0, 10), count: 0 });
    }
    for (const a of apps) {
      const key = a.submittedAt.toISOString().slice(0, 10);
      const row = days.find((d) => d.date === key);
      if (row) row.count++;
    }

    const perPosition = new Map<number, number>();
    apps.forEach((a) => perPosition.set(a.positionId, (perPosition.get(a.positionId) ?? 0) + 1));

    return {
      totals: {
        total: apps.length,
        eligible,
        pending: count('PENDING'),
        underReview: count('UNDER_REVIEW'),
        approved: count('APPROVED'),
        rejected: count('REJECTED'),
        positions: positions.length,
        activePositions,
      },
      recentApplications: recent.map((a) => ({
        id: a.id, referenceNumber: a.referenceNumber, fullName: a.candidate.fullName,
        matricNumber: a.candidate.matricNumber, position: a.position.name, status: a.status, submittedAt: a.submittedAt,
      })),
      trend: days,
      byLevel: byLevelRaw.map((r) => ({ level: r.level, count: r._count._all })),
      byPosition: positions
        .map((p) => ({ positionId: p.id, position: p.name, count: perPosition.get(p.id) ?? 0 }))
        .filter((p) => p.count > 0)
        .sort((a, b) => b.count - a.count),
      recentActivity: activity,
    };
  }

  async logs(page = 1, limit = 25) {
    const [total, items] = await this.prisma.$transaction([
      this.prisma.auditLog.count(),
      this.prisma.auditLog.findMany({ skip: (page - 1) * limit, take: limit, orderBy: { createdAt: 'desc' } }),
    ]);
    return { items, total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
  }
}

@Controller('admin')
@UseGuards(JwtAuthGuard, RolesGuard)
export class DashboardController {
  constructor(private s: DashboardService) {}
  @Get('dashboard') overview() { return this.s.overview(); }
  @Get('audit-logs') logs(@Query() q: LogQuery) { return this.s.logs(q.page, q.limit); }
}

@Module({ controllers: [DashboardController], providers: [DashboardService] })
export class AdminModule {}
