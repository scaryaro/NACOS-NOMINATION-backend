import {
  Body, ConflictException, Controller, Delete, Get, Injectable, Module, NotFoundException,
  Param, ParseIntPipe, Patch, Post, UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, MaxLength, MinLength } from 'class-validator';
import { PrismaService } from '../prisma/prisma.service';
import { AdminCtx, AuditService } from '../common/audit.service';
import { CurrentAdmin, JwtAuthGuard, Roles, RolesGuard } from '../auth/auth.guards';

export class CreateCourseDto {
  @IsString() @MinLength(2) @MaxLength(120) name: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}
export class UpdateCourseDto {
  @IsOptional() @IsString() @MinLength(2) @MaxLength(120) name?: string;
  @IsOptional() @IsBoolean() isActive?: boolean;
}

@Injectable()
export class CoursesService {
  constructor(private prisma: PrismaService, private audit: AuditService) {}

  listPublic() {
    return this.prisma.course.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true } });
  }
  async listAdmin() {
    const rows = await this.prisma.course.findMany({ orderBy: { name: 'asc' }, include: { _count: { select: { candidates: true } } } });
    return rows.map(({ _count, ...c }) => ({ ...c, applicantCount: _count.candidates }));
  }
  async create(dto: CreateCourseDto, admin: AdminCtx) {
    const name = dto.name.trim();
    if (await this.prisma.course.findUnique({ where: { name } })) throw new ConflictException('This course already exists.');
    const c = await this.prisma.course.create({ data: { name, isActive: dto.isActive ?? true } });
    await this.audit.log(admin, 'COURSE_CREATE', `Added course "${c.name}".`);
    return c;
  }
  async update(id: number, dto: UpdateCourseDto, admin: AdminCtx) {
    const existing = await this.prisma.course.findUnique({ where: { id } });
    if (!existing) throw new NotFoundException('Course not found.');
    if (dto.name && dto.name.trim() !== existing.name && (await this.prisma.course.findUnique({ where: { name: dto.name.trim() } }))) {
      throw new ConflictException('This course already exists.');
    }
    const c = await this.prisma.course.update({ where: { id }, data: { ...dto, name: dto.name?.trim() } });
    await this.audit.log(admin, 'COURSE_UPDATE', `Updated course "${existing.name}".`);
    return c;
  }
  async remove(id: number, admin: AdminCtx) {
    const c = await this.prisma.course.findUnique({ where: { id }, include: { _count: { select: { candidates: true } } } });
    if (!c) throw new NotFoundException('Course not found.');
    if (c._count.candidates > 0) {
      throw new ConflictException('This course is used by existing applications. Deactivate it instead of deleting it.');
    }
    await this.prisma.course.delete({ where: { id } });
    await this.audit.log(admin, 'COURSE_DELETE', `Deleted course "${c.name}".`);
    return { message: 'Course deleted.' };
  }
}

@Controller('courses')
export class PublicCoursesController {
  constructor(private s: CoursesService) {}
  @Get() list() { return this.s.listPublic(); }
}

@Controller('admin/courses')
@UseGuards(JwtAuthGuard, RolesGuard)
export class AdminCoursesController {
  constructor(private s: CoursesService) {}
  @Get() list() { return this.s.listAdmin(); }
  @Post() create(@Body() dto: CreateCourseDto, @CurrentAdmin() a: AdminCtx) { return this.s.create(dto, a); }
  @Patch(':id') update(@Param('id', ParseIntPipe) id: number, @Body() dto: UpdateCourseDto, @CurrentAdmin() a: AdminCtx) {
    return this.s.update(id, dto, a);
  }
  @Delete(':id') @Roles('SUPER_ADMIN') remove(@Param('id', ParseIntPipe) id: number, @CurrentAdmin() a: AdminCtx) {
    return this.s.remove(id, a);
  }
}

@Module({ controllers: [PublicCoursesController, AdminCoursesController], providers: [CoursesService] })
export class CoursesModule {}
