import {
  BadRequestException, Body, ConflictException, Controller, Delete, Get, Injectable, Module,
  NotFoundException, Param, ParseIntPipe, Patch, Post, UseGuards,
} from '@nestjs/common';
import { Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min, MinLength } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AdminCtx, AuditService } from '../common/audit.service';
import { CurrentAdmin, JwtAuthGuard, Roles, RolesGuard } from '../auth/auth.guards';

export class CreatePositionDto {
  @IsString() @MinLength(2) @MaxLength(100) name: string;
  @Type(() => Number) @IsIn([100, 200, 300, 400]) requiredLevel: number;
  @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(5) minimumCGPA: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class UpdatePositionDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(100) name?: string;
  @IsOptional() @Type(() => Number) @IsIn([100, 200, 300, 400]) requiredLevel?: number;
  @IsOptional() @Type(() => Number) @IsNumber({ maxDecimalPlaces: 2 }) @Min(0) @Max(5) minimumCGPA?: number;
  @IsOptional() @IsBoolean() isActive?: boolean;
  @IsOptional() @Type(() => Number) @IsInt() sortOrder?: number;
}

const ser = <T extends Record<string, any>>(p: T) => ({ ...p, minimumCGPA: Number(p.minimumCGPA) });

@Injectable()
export class PositionsService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  async listPublic() {
    const rows = await this.prisma.position.findMany({
      where: { isActive: true },
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, requiredLevel: true, minimumCGPA: true },
    });
    return rows.map(ser);
  }

  async getPublic(id: number) {
    const p = await this.prisma.position.findFirst({
      where: { id, isActive: true },
      select: { id: true, name: true, requiredLevel: true, minimumCGPA: true },
    });
    if (!p) throw new NotFoundException('Position not found.');
    return ser(p);
  }

  async listAdmin() {
    const rows = await this.prisma.position.findMany({
      orderBy: [{ sortOrder: 'asc' }, { id: 'asc' }],
      include: { _count: { select: { applications: true } } },
    });
    return rows.map(({ _count, ...p }) => ({ ...ser(p), applicantCount: _count.applications }));
  }

  async create(dto: CreatePositionDto, admin: AdminCtx) {
    const name = dto.name.trim();
    if (await this.prisma.position.findUnique({ where: { name } })) {
      throw new ConflictException('A position with this name already exists.');
    }
    const max = await this.prisma.position.aggregate({ _max: { sortOrder: true } });
    const p = await this.prisma.position.create({
      data: { name, requiredLevel: dto.requiredLevel, minimumCGPA: dto.minimumCGPA, isActive: dto.isActive ?? true, sortOrder: (max._max.sortOrder ?? 0) + 1 },
    });
    await this.audit.log(admin, 'POSITION_CREATE', `Created position "${p.name}" (${p.requiredLevel} Level, ${dto.minimumCGPA.toFixed(2)} CGPA).`);
    return ser(p);
  }

  async update(id: number, dto: UpdatePositionDto, admin: AdminCtx) {
    const existing = await this.prisma.position.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Position not found.');
    if (dto.name && dto.name.trim() !== existing.name) {
      const clash = await this.prisma.position.findUnique({ where: { name: dto.name.trim() } });
      if (clash) throw new ConflictException('A position with this name already exists.');
    }
    const p = await this.prisma.position.update({ where: { id }, data: { ...dto, name: dto.name?.trim() } });
    await this.audit.log(
      admin, 'POSITION_UPDATE',
      `Updated position "${existing.name}": ${Object.entries(dto).map(([k, v]) => `${k}=${v}`).join(', ')}.`,
    );
    return ser(p);
  }

  async remove(id: number, admin: AdminCtx) {
    const p = await this.prisma.position.findUnique({ where: { id }, include: { _count: { select: { applications: true } } } });
    if (!p) throw new NotFoundException('Position not found.');
    if (p._count.applications > 0) {
      throw new ConflictException(
        `"${p.name}" already has ${p._count.applications} application(s) and cannot be deleted. Deactivate it instead to preserve the records.`,
      );
    }
    await this.prisma.position.delete({ where: { id } });
    await this.audit.log(admin, 'POSITION_DELETE', `Deleted position "${p.name}".`);
    return { message: 'Position deleted.' };
  }
}

@Controller('positions')
export class PublicPositionsController {
  constructor(private s: PositionsService) {}
  @Get() list() { return this.s.listPublic(); }
  @Get(':id') one(@Param('id', ParseIntPipe) id: number) { return this.s.getPublic(id); }
}

@Controller('admin/positions')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminPositionsController {
  constructor(private s: PositionsService) {}
  @Get() list() { return this.s.listAdmin(); }
  @Post() create(@Body() dto: CreatePositionDto, @CurrentAdmin() a: AdminCtx) { return this.s.create(dto, a); }
  @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdatePositionDto, @CurrentAdmin() a: AdminCtx) {
    if (!Object.keys(dto).length) throw new BadRequestException('Nothing to update.');
    return this.s.update(id, dto, a);
  }
  @Delete(':id') @Roles('SUPER_ADMIN') remove(@Param('id', ParseIntPipe) id: number, @CurrentAdmin() a: AdminCtx) {
    return this.s.remove(id, a);
  }
}

@Module({ controllers: [PublicPositionsController, AdminPositionsController], providers: [PositionsService], exports: [PositionsService] })
export class PositionsModule {}
