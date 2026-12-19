import { BadRequestException, Injectable, UnauthorizedException } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../common/audit.service';
import { ChangePasswordDto, LoginDto, UpdateProfileDto } from './auth.dto';

@Injectable()
export class AuthService {
  // Compared against when the e-mail is unknown so response time doesn't reveal valid accounts.
  private dummyHash = bcrypt.hashSync('not-a-real-password', 12);

  constructor(private prisma: PrismaService, private jwt: JwtService, private audit: AuditService) {}

  private pub(a: { id: number; fullName: string; email: string; role: string }) {
    return { id: a.id, fullName: a.fullName, email: a.email, role: a.role };
  }

  async login(dto: LoginDto) {
    const admin = await this.prisma.admin.findUnique({ where: { email: dto.email.trim().toLowerCase() } });
    const ok = await bcrypt.compare(dto.password, admin?.password ?? this.dummyHash);
    if (!admin || !ok || !admin.isActive) throw new UnauthorizedException('Invalid email or password.');
    const token = await this.jwt.signAsync({ sub: admin.id, role: admin.role });
    await this.audit.log(admin, 'LOGIN', `${admin.fullName} signed in.`);
    return { token, admin: this.pub(admin) };
  }

  async me(id: number) {
    const a = await this.prisma.admin.findUniqueOrThrow({ where: { id } });
    return { ...this.pub(a), createdAt: a.createdAt };
  }

  async updateProfile(id: number, dto: UpdateProfileDto) {
    const a = await this.prisma.admin.update({ where: { id }, data: { fullName: dto.fullName.trim() } });
    await this.audit.log(a, 'PROFILE_UPDATE', 'Updated own profile.');
    return this.pub(a);
  }

  async changePassword(id: number, dto: ChangePasswordDto) {
    const a = await this.prisma.admin.findUniqueOrThrow({ where: { id } });
    if (!(await bcrypt.compare(dto.currentPassword, a.password))) {
      throw new BadRequestException('Current password is incorrect.');
    }
    await this.prisma.admin.update({ where: { id }, data: { password: await bcrypt.hash(dto.newPassword, 12) } });
    await this.audit.log(a, 'PASSWORD_CHANGE', 'Changed own password.');
    return { message: 'Password updated.' };
  }
}
