import { Module } from '@nestjs/common';
import { AdminAuthService } from './admin-auth.service';
import { AuthorAuthService } from './author-auth.service';
import { OrganizerAuthService } from './organizer-auth.service';

@Module({
  providers: [AdminAuthService, AuthorAuthService, OrganizerAuthService],
  exports: [AdminAuthService, AuthorAuthService, OrganizerAuthService],
})
export class AuthModule {}
