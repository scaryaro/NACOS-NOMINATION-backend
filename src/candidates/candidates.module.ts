import { Injectable, Module } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { normalizeMatric } from '../common/utils';

@Injectable()
export class CandidatesService {
  constructor(private prisma: PrismaService) {}
  async matricExists(matric: string) {
    const c = await this.prisma.candidate.findUnique({ where: { matricNumber: normalizeMatric(matric) }, select: { id: true } });
    return !!c;
  }
}

@Module({ providers: [CandidatesService], exports: [CandidatesService] })
export class CandidatesModule {}
