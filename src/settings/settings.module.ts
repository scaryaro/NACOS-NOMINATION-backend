import { BadRequestException, Body, Controller, Get, Injectable, Module, Patch, UseGuards } from '@nestjs/common';
import { ElectionSetting } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AdminCtx, AuditService } from '../common/audit.service';
import { CurrentAdmin, JwtAuthGuard, RolesGuard } from '../auth/auth.guards';
import { UpdateSettingsDto } from './settings.dto';

export interface WindowState {
  isOpen: boolean;
  reason: null | 'CLOSED' | 'NOT_YET_OPEN' | 'DEADLINE_PASSED';
  message: string | null;
}

@Injectable()
export class SettingsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  get(): Promise<ElectionSetting> {
    // If the table is empty (seed not run) create a safe, CLOSED default.
    return this.prisma.electionSetting.upsert({
      where: { id: 1 },
      update: {},
      create: {
        id: 1,
        electionTitle: 'NACOS 2027 Executive Election',
        academicSession: '2027',
        associationName: 'Nigeria Association of Computing Students (NACOS)',
        universityName: "Sa'adu Zungur University, Bauchi State",
        applicationStatus: 'CLOSED',
      },
    });
  }

  /** Single source of truth for "can students apply right now?" - evaluated on every request. */
  state(s: ElectionSetting, now = new Date()): WindowState {
    const closedMsg = `Applications for the NACOS ${s.academicSession} academic session are currently closed.`;
    if (s.applicationStatus === 'CLOSED') return { isOpen: false, reason: 'CLOSED', message: closedMsg };
    if (s.openingDate && now < s.openingDate) {
      return {
        isOpen: false,
        reason: 'NOT_YET_OPEN',
        message: `Applications for the NACOS ${s.academicSession} academic session have not opened yet.`,
      };
    }
    if (s.closingDate && now > s.closingDate) return { isOpen: false, reason: 'DEADLINE_PASSED', message: closedMsg };
    return { isOpen: true, reason: null, message: null };
  }

  async publicView() {
    const s = await this.get();
    const st = this.state(s);
    return {
      electionTitle: s.electionTitle,
      academicSession: s.academicSession,
      associationName: s.associationName,
      universityName: s.universityName,
      contactEmail: s.contactEmail,
      contactPhone: s.contactPhone,
      openingDate: s.openingDate,
      closingDate: s.closingDate,
      applicationStatus: s.applicationStatus,
      isOpen: st.isOpen,
      closedReason: st.reason,
      message: st.message,
      serverTime: new Date().toISOString(),
    };
  }

  async update(dto: UpdateSettingsDto, admin: AdminCtx) {
    const current = await this.get();
    const opening = dto.openingDate !== undefined ? (dto.openingDate ? new Date(dto.openingDate) : null) : current.openingDate;
    const closing = dto.closingDate !== undefined ? (dto.closingDate ? new Date(dto.closingDate) : null) : current.closingDate;
    if (opening && closing && closing <= opening) {
      throw new BadRequestException('The closing date must be after the opening date.');
    }
    const data: any = { ...dto };
    if (dto.openingDate !== undefined) data.openingDate = opening;
    if (dto.closingDate !== undefined) data.closingDate = closing;
    const updated = await this.prisma.electionSetting.update({ where: { id: 1 }, data });
    await this.audit.log(admin, 'SETTINGS_UPDATE', `Updated election settings (${Object.keys(dto).join(', ')}).`);
    return updated;
  }
}

@Controller('election-settings')
export class PublicSettingsController {
  constructor(private settings: SettingsService) {}
  @Get() get() { return this.settings.publicView(); }
}

@Controller('admin/settings')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminSettingsController {
  constructor(private settings: SettingsService) {}
  @Get() async get() {
    const s = await this.settings.get();
    return { ...s, ...this.settings.state(s) };
  }
  @Patch() async update(@Body() dto: UpdateSettingsDto, @CurrentAdmin() admin: AdminCtx) {
    const s = await this.settings.update(dto, admin);
    return { ...s, ...this.settings.state(s) };
  }
}

@Module({
  controllers: [PublicSettingsController, AdminSettingsController],
  providers: [SettingsService],
  exports: [SettingsService],
})
export class SettingsModule {}
