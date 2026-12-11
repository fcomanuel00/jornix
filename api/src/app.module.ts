import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { Db } from './db.service.js';
import { AuthGuard } from './auth/auth.guard.js';
import { AuthController } from './auth/auth.controller.js';
import { CompanyController } from './company/company.controller.js';
import { TimeController } from './time/time.controller.js';
import { LeaveController } from './leave/leave.controller.js';
import { FilesController } from './files/files.controller.js';
import { HealthController } from './health.controller.js';

@Module({
  imports: [
    JwtModule.register({
      global: true,
      secret: process.env.JWT_SECRET,
      signOptions: { expiresIn: '30d' },
    }),
  ],
  controllers: [HealthController, AuthController, CompanyController, TimeController, LeaveController, FilesController],
  providers: [Db, { provide: APP_GUARD, useClass: AuthGuard }],
})
export class AppModule {}
