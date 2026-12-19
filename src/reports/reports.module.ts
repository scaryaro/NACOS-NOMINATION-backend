import { BadRequestException, Controller, Get, Injectable, Module, Query, StreamableFile, UseGuards } from '@nestjs/common';
import * as ExcelJS from 'exceljs';
import { PrismaService } from '../prisma/prisma.service';
import { AdminCtx, AuditService } from '../common/audit.service';
import { CurrentAdmin, JwtAuthGuard, RolesGuard } from '../auth/auth.guards';
import { ApplicationsModule } from '../applications/applications.module';
import { ApplicationsService } from '../applications/applications.service';
import { ListApplicationsQuery } from '../applications/applications.dto';
import { SettingsModule, SettingsService } from '../settings/settings.module';
import { toCsv } from '../common/utils';

const blank = () => ({ total: 0, pending: 0, underReview: 0, approved: 0, rejected: 0 });
const bump = (o: ReturnType<typeof blank>, status: string) => {
  o.total++;
  if (status === 'PENDING') o.pending++;
  else if (status === 'UNDER_REVIEW') o.underReview++;
  else if (status === 'APPROVED') o.approved++;
  else if (status === 'REJECTED') o.rejected++;
};

@Injectable()
export class ReportsService {
  constructor(
    private prisma: PrismaService,
    private apps: ApplicationsService,
    private settings: SettingsService,
    private audit: AuditService,
  ) {}

  async summary() {
    const [rows, positions, s] = await Promise.all([
      this.apps.findAll({}),
      this.prisma.position.findMany({ orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }] }),
      this.settings.get(),
    ]);
    const byPosition = positions.map((p) => ({
      positionId: p.id, name: p.name, requiredLevel: p.requiredLevel, minimumCGPA: Number(p.minimumCGPA), isActive: p.isActive, ...blank(),
    }));
    const byLevel = [100, 200, 300, 400].map((level) => ({ level, ...blank() }));
    const overall = blank();
    let eligible = 0;
    for (const a of rows) {
      const bp = byPosition.find((p) => p.positionId === a.position.id);
      if (bp) bump(bp, a.status);
      const bl = byLevel.find((l) => l.level === a.level);
      if (bl) bump(bl, a.status);
      bump(overall, a.status);
      if (a.meetsCurrentRequirements) eligible++;
    }
    return {
      generatedAt: new Date().toISOString(),
      branding: { associationName: s.associationName, universityName: s.universityName, electionTitle: s.electionTitle, academicSession: s.academicSession },
      overall,
      eligibility: { eligible, notEligible: rows.length - eligible, rejected: overall.rejected },
      byPosition,
      byLevel,
    };
  }

  async export(q: ListApplicationsQuery, format: string, admin: AdminCtx) {
    if (!['csv', 'xlsx'].includes(format)) throw new BadRequestException('format must be "csv" or "xlsx".');
    const rows = await this.apps.findAll(q);
    const headers = [
      'S/N', 'Application Reference', 'Full Name', 'Matric Number', 'Course', 'Level', 'Phone Number', 'CGPA',
      'Applied Position', 'Required Level', 'Required CGPA', 'Meets Requirements', 'Status', 'Previous Position',
      'Reason for Applying', 'Submitted At',
    ];
    const data = rows.map((a, i) => [
      i + 1, a.referenceNumber, a.fullName, a.matricNumber, a.course, a.level, a.phoneNumber, a.cgpa.toFixed(2),
      a.position.name, a.position.requiredLevel, a.position.minimumCGPA.toFixed(2),
      a.meetsCurrentRequirements ? 'Yes' : 'No', a.status, a.previousPosition ?? '', a.reasonForApplying,
      a.submittedAt.toISOString(),
    ]);
    await this.audit.log(admin, 'EXPORT', `Exported ${rows.length} application(s) as ${format.toUpperCase()}.`);
    const stamp = new Date().toISOString().slice(0, 10);

    if (format === 'csv') {
      return new StreamableFile(Buffer.from(toCsv(headers, data), 'utf8'), {
        type: 'text/csv; charset=utf-8',
        disposition: `attachment; filename="nacos-applications-${stamp}.csv"`,
      });
    }
    const wb = new ExcelJS.Workbook();
    wb.creator = 'NACOS Election Portal';
    const ws = wb.addWorksheet('Applications');
    ws.columns = headers.map((h, i) => ({ header: h, key: `c${i}`, width: [6, 22, 28, 20, 26, 8, 16, 8, 28, 14, 14, 18, 14, 24, 60, 24][i] }));
    data.forEach((r) => ws.addRow(r.map((v) => (typeof v === 'string' ? v : v))));
    const head = ws.getRow(1);
    head.font = { bold: true, color: { argb: 'FFFFFFFF' } };
    head.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF075B35' } };
    ws.views = [{ state: 'frozen', ySplit: 1 }];
    const buf = Buffer.from(await wb.xlsx.writeBuffer());
    return new StreamableFile(buf, {
      type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      disposition: `attachment; filename="nacos-applications-${stamp}.xlsx"`,
    });
  }
}

@Controller('admin/reports')
@UseGuards(JwtAuthGuard, RolesGuard)
export class ReportsController {
  constructor(private s: ReportsService) {}
  @Get() summary() { return this.s.summary(); }
  @Get('export') export(@Query() q: ListApplicationsQuery, @Query('format') format = 'xlsx', @CurrentAdmin() a: AdminCtx) {
    return this.s.export(q, format, a);
  }
}

@Module({ imports: [ApplicationsModule, SettingsModule], controllers: [ReportsController], providers: [ReportsService] })
export class ReportsModule {}
