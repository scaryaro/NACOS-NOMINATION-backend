import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import { ApplicationsService } from './applications.service';
import { CheckMatricDto, CreateApplicationDto, ListApplicationsQuery, TrackApplicationDto, UpdateStatusDto } from './applications.dto';
import { CurrentAdmin, JwtAuthGuard, Roles, RolesGuard } from '../auth/auth.guards';
import { AdminCtx } from '../common/audit.service';
import { SettingsModule } from '../settings/settings.module';
import { CandidatesModule } from '../candidates/candidates.module';

@Controller('applications')
export class PublicApplicationsController {
  constructor(private s: ApplicationsService) {}

  @Post()
  @Throttle({ default: { limit: 6, ttl: 60_000 } })
  submit(@Body() dto: CreateApplicationDto) {
    return this.s.submit(dto);
  }

  @Post('check-matric')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  check(@Body() dto: CheckMatricDto) {
    return this.s.matricExists(dto.matricNumber);
  }

  // Matric-only lookup. Tight rate limit against guessing, and only non-sensitive
  // fields are returned (never phone, CGPA or the reason for applying).
  @Post('track')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  track(@Body() dto: TrackApplicationDto) {
    return this.s.track(dto.matricNumber);
  }
}

@Controller('admin/applications')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminApplicationsController {
  constructor(private s: ApplicationsService) {}

  @Get() list(@Query() q: ListApplicationsQuery) { return this.s.list(q); }
  @Get(':id') one(@Param('id', ParseIntPipe) id: number) { return this.s.findOne(id); }

  @Patch(':id/status')
  status(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateStatusDto, @CurrentAdmin() a: AdminCtx) {
    return this.s.updateStatus(id, dto.status, a);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN')
  remove(@Param('id', ParseIntPipe) id: number, @CurrentAdmin() a: AdminCtx) {
    return this.s.remove(id, a);
  }
}

@Module({
  imports: [SettingsModule, CandidatesModule],
  controllers: [PublicApplicationsController, AdminApplicationsController],
  providers: [ApplicationsService],
  exports: [ApplicationsService],
})
export class ApplicationsModule {}
