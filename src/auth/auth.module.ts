import { Body, Controller, Get, Global, HttpCode, Module, Patch, Post, UseGuards } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { Throttle } from '@nestjs/throttler';
import { AuthService } from './auth.service';
import { ChangePasswordDto, LoginDto, UpdateProfileDto } from './auth.dto';
import { CurrentAdmin, JwtAuthGuard, RolesGuard } from './auth.guards';
import { AdminCtx, AuditService } from '../common/audit.service';

@Controller('admin')
export class AuthController {
  constructor(private auth: AuthService, private audit: AuditService) {}

  @Post('login')
  @HttpCode(200)
  @Throttle({ default: { limit: 5, ttl: 60_000 } }) // brute-force protection
  login(@Body() dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post('logout')
  @HttpCode(200)
  @UseGuards(JwtAuthGuard)
  async logout(@CurrentAdmin() admin: AdminCtx) {
    await this.audit.log(admin, 'LOGOUT', `${admin.fullName} signed out.`);
    return { message: 'Signed out.' };
  }

  @Get('me')
  @UseGuards(JwtAuthGuard)
  me(@CurrentAdmin() admin: AdminCtx) {
    return this.auth.me(admin.id);
  }

  @Patch('profile')
  @UseGuards(JwtAuthGuard)
  profile(@CurrentAdmin() admin: AdminCtx, @Body() dto: UpdateProfileDto) {
    return this.auth.updateProfile(admin.id, dto);
  }

  @Patch('password')
  @UseGuards(JwtAuthGuard)
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  password(@CurrentAdmin() admin: AdminCtx, @Body() dto: ChangePasswordDto) {
    return this.auth.changePassword(admin.id, dto);
  }
}

@Global()
@Module({
  imports: [
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (cfg: ConfigService) => {
        const secret = cfg.get<string>('JWT_SECRET');
        if (!secret || secret.length < 24) throw new Error('JWT_SECRET must be set and at least 24 characters long.');
        return { secret, signOptions: { expiresIn: cfg.get<string>('JWT_EXPIRES_IN') || '8h' } };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtAuthGuard, RolesGuard],
  exports: [JwtModule, JwtAuthGuard, RolesGuard],
})
export class AuthModule {}
