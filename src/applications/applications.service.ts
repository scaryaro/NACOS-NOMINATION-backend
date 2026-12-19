import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ApplicationStatus, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { AdminCtx, AuditService } from '../common/audit.service';
import { SettingsService } from '../settings/settings.module';
import { CandidatesService } from '../candidates/candidates.module';
import { MATRIC_REGEX, NG_PHONE, checkEligibility, normalizeMatric, normalizePhone } from '../common/utils';
import { CreateApplicationDto, ListApplicationsQuery } from './applications.dto';

export const DUPLICATE_MESSAGE =
  'An application has already been submitted with this matriculation number. Each student is permitted to apply for only one position.';

const include = { candidate: { include: { course: true } }, position: true } satisfies Prisma.ApplicationInclude;
type Full = Prisma.ApplicationGetPayload<{ include: typeof include }>;

@Injectable()
export class ApplicationsService {
  constructor(
    private prisma: PrismaService,
    private settings: SettingsService,
    private candidates: CandidatesService,
    private audit: AuditService,
  ) {}

  // ------------------------------------------------------------------ public submission
  async submit(dto: CreateApplicationDto) {
    // 1. Window (status + opening + closing date) is re-evaluated on the server for every request.
    const settings = await this.settings.get();
    const state = this.settings.state(settings);
    if (!state.isOpen) throw new ForbiddenException({ message: state.message, code: 'APPLICATIONS_CLOSED' });

    // 2. Normalise + validate
    const matric = normalizeMatric(dto.matricNumber);
    if (!MATRIC_REGEX.test(matric)) throw new BadRequestException('Enter a valid matriculation number.');
    const phone = normalizePhone(dto.phoneNumber);
    if (!NG_PHONE.test(phone)) throw new BadRequestException('Enter a valid Nigerian phone number, e.g. 08012345678.');

    // 3. One application per student (fast path; the UNIQUE index below is the real guarantee)
    if (await this.candidates.matricExists(matric)) {
      throw new ConflictException({ message: DUPLICATE_MESSAGE, code: 'DUPLICATE_APPLICATION' });
    }

    // 4. Look up course + position from the DB and verify eligibility ON THE SERVER
    const [course, position] = await Promise.all([
      this.prisma.course.findFirst({ where: { id: dto.courseId, isActive: true } }),
      this.prisma.position.findUnique({ where: { id: dto.positionId } }),
    ]);
    if (!course) throw new BadRequestException('The selected course is not available.');
    if (!position || !position.isActive) throw new BadRequestException('The selected position is not available.');

    const elig = checkEligibility(dto.level, dto.cgpa, position);
    if (!elig.eligible) throw new BadRequestException({ message: elig.message, code: 'NOT_ELIGIBLE' });

    // 5. Atomic save. Concurrent duplicate requests collide on the UNIQUE matricNumber index.
    try {
      const saved = await this.prisma.$transaction(async (tx) => {
        const candidate = await tx.candidate.create({
          data: {
            fullName: dto.fullName.replace(/\s+/g, ' '),
            matricNumber: matric,
            courseId: course.id,
            level: dto.level,
            phoneNumber: phone,
          },
        });
        const created = await tx.application.create({
          data: {
            referenceNumber: `TMP-${randomUUID()}`,
            candidateId: candidate.id,
            positionId: position.id,
            cgpa: dto.cgpa,
            reasonForApplying: dto.reasonForApplying,
            previousPosition: dto.previousPosition || null,
          },
        });
        return tx.application.update({
          where: { id: created.id },
          data: { referenceNumber: `${settings.referencePrefix}-${String(created.id).padStart(5, '0')}` },
        });
      });
      return {
        referenceNumber: saved.referenceNumber,
        submittedAt: saved.submittedAt,
        fullName: dto.fullName,
        position: position.name,
        message: `Your application has been submitted successfully. Your application reference number is ${saved.referenceNumber}.`,
      };
    } catch (e) {
      if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === 'P2002') {
        throw new ConflictException({ message: DUPLICATE_MESSAGE, code: 'DUPLICATE_APPLICATION' });
      }
      throw e;
    }
  }

  async matricExists(matric: string) {
    return { exists: await this.candidates.matricExists(matric) };
  }

  /**
   * Public status lookup by matric number. Returns only non-sensitive fields and
   * uses one generic message for any miss so it cannot confirm who has applied.
   */
  async track(matricInput: string) {
    const matric = normalizeMatric(matricInput);
    const a = await this.prisma.application.findFirst({
      where: { candidate: { is: { matricNumber: matric } } },
      include: { candidate: true, position: true },
    });
    if (!a) {
      throw new NotFoundException({
        message: 'No application was found for that matriculation number.',
        code: 'APPLICATION_NOT_FOUND',
      });
    }
    return {
      referenceNumber: a.referenceNumber,
      fullName: a.candidate.fullName,
      position: a.position.name,
      status: a.status,
      submittedAt: a.submittedAt,
      updatedAt: a.updatedAt,
    };
  }

  // ------------------------------------------------------------------ admin
  serialize(a: Full) {
    const elig = checkEligibility(a.candidate.level, a.cgpa.toString(), a.position);
    return {
      id: a.id,
      referenceNumber: a.referenceNumber,
      fullName: a.candidate.fullName,
      matricNumber: a.candidate.matricNumber,
      course: a.candidate.course.name,
      level: a.candidate.level,
      phoneNumber: a.candidate.phoneNumber,
      cgpa: Number(a.cgpa),
      position: {
        id: a.position.id,
        name: a.position.name,
        requiredLevel: a.position.requiredLevel,
        minimumCGPA: Number(a.position.minimumCGPA),
      },
      reasonForApplying: a.reasonForApplying,
      previousPosition: a.previousPosition,
      status: a.status,
      submittedAt: a.submittedAt,
      updatedAt: a.updatedAt,
      meetsCurrentRequirements: elig.eligible,
    };
  }

  buildWhere(q: ListApplicationsQuery): Prisma.ApplicationWhereInput {
    const where: Prisma.ApplicationWhereInput = {};
    if (q.search?.trim()) {
      const s = q.search.trim();
      where.OR = [
        { referenceNumber: { contains: s, mode: 'insensitive' } },
        { candidate: { fullName: { contains: s, mode: 'insensitive' } } },
        { candidate: { matricNumber: { contains: normalizeMatric(s) } } },
        { candidate: { phoneNumber: { contains: normalizePhone(s) } } },
      ];
    }
    if (q.positionId) where.positionId = q.positionId;
    if (q.status) where.status = q.status;
    if (q.level) where.candidate = { is: { level: q.level } };
    if (q.minCgpa !== undefined || q.maxCgpa !== undefined) {
      where.cgpa = { ...(q.minCgpa !== undefined && { gte: q.minCgpa }), ...(q.maxCgpa !== undefined && { lte: q.maxCgpa }) };
    }
    if (q.dateFrom || q.dateTo) {
      where.submittedAt = {
        ...(q.dateFrom && { gte: new Date(q.dateFrom.slice(0, 10) + 'T00:00:00.000Z') }),
        ...(q.dateTo && { lte: new Date(q.dateTo.slice(0, 10) + 'T23:59:59.999Z') }),
      };
    }
    return where;
  }

  async list(q: ListApplicationsQuery) {
    const page = q.page ?? 1;
    const limit = q.limit ?? 20;
    const where = this.buildWhere(q);
    const [total, rows] = await this.prisma.$transaction([
      this.prisma.application.count({ where }),
      this.prisma.application.findMany({
        where, include, skip: (page - 1) * limit, take: limit,
        orderBy: { submittedAt: q.order ?? 'desc' },
      }),
    ]);
    return { items: rows.map((r) => this.serialize(r)), total, page, limit, pages: Math.max(1, Math.ceil(total / limit)) };
  }

  async findAll(q: ListApplicationsQuery) {
    const rows = await this.prisma.application.findMany({ where: this.buildWhere(q), include, orderBy: { submittedAt: 'asc' } });
    return rows.map((r) => this.serialize(r));
  }

  async findOne(id: number) {
    const a = await this.prisma.application.findUnique({ where: { id }, include });
    if (!a) throw new NotFoundException('Application not found.');
    return this.serialize(a);
  }

  async updateStatus(id: number, status: ApplicationStatus, admin: AdminCtx) {
    const existing = await this.prisma.application.findUnique({ where: { id }, include });
    if (!existing) throw new NotFoundException('Application not found.');
    const updated = await this.prisma.application.update({ where: { id }, data: { status }, include });
    await this.audit.log(
      admin, 'APPLICATION_STATUS',
      `Changed ${existing.referenceNumber} (${existing.candidate.fullName}) from ${existing.status} to ${status}.`,
    );
    return this.serialize(updated);
  }

  async remove(id: number, admin: AdminCtx) {
    const a = await this.prisma.application.findUnique({ where: { id }, include });
    if (!a) throw new NotFoundException('Application not found.');
    // Deleting the candidate cascades to the application and frees the matric number.
    await this.prisma.candidate.delete({ where: { id: a.candidateId } });
    await this.audit.log(
      admin, 'APPLICATION_DELETE',
      `Deleted ${a.referenceNumber} (${a.candidate.fullName}, ${a.candidate.matricNumber}, ${a.position.name}).`,
    );
    return { message: 'Application deleted.' };
  }
}
