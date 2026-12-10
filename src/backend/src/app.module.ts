import { Module } from "@nestjs/common";
import { APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { DatabaseModule } from "./modules/database/database.module.js";
import { AccessModule } from "./modules/access/access.module.js";
import { TreeStatusGuard } from "./modules/access/tree-status.guard.js";
import { HealthModule } from "./modules/health/health.module.js";
import { AuthModule } from "./modules/auth/auth.module.js";
import { MailModule } from "./modules/mail/mail.module.js";
import { TreesModule } from "./modules/trees/trees.module.js";
import { MembershipsModule } from "./modules/memberships/memberships.module.js";
import { EventsModule } from "./modules/events/events.module.js";
import { AiModule } from "./modules/ai/ai.module.js";
import { BookModule } from "./modules/book/book.module.js";
import { OverviewModule } from "./modules/overview/overview.module.js";
import { PublicModule } from "./modules/public/public.module.js";
import { KinshipModule } from "./modules/kinship/kinship.module.js";
import { PreferencesModule } from "./modules/preferences/preferences.module.js";
import { ArchiveModule } from "./modules/archive/archive.module.js";
import { ProfileSyncModule } from "./modules/profile/profile-sync.module.js";
import { AdminModule } from "./modules/admin/admin.module.js";
import { HistoryModule } from "./modules/history/history.module.js";
import { ChangeSetsModule } from "./modules/change-sets/change-sets.module.js";
import { RemindersModule } from "./modules/reminders/reminders.module.js";
import { AccountModule } from "./modules/account/account.module.js";
import { FaceQueueModule } from "./modules/faces/face-queue.module.js";
import { FacesModule } from "./modules/faces/faces.module.js";

@Module({
  imports: [
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 300 }]),
    DatabaseModule,
    AccessModule,
    MailModule,
    FaceQueueModule,
    AuthModule,
    AccountModule,
    TreesModule,
    MembershipsModule,
    EventsModule,
    AiModule,
    BookModule,
    OverviewModule,
    PublicModule,
    KinshipModule,
    PreferencesModule,
    ProfileSyncModule,
    ArchiveModule,
    FacesModule,
    AdminModule,
    HistoryModule,
    ChangeSetsModule,
    RemindersModule,
    HealthModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    // Gia phả bị quản trị viên khóa: chặn mọi route có :treeId.
    { provide: APP_GUARD, useClass: TreeStatusGuard },
  ],
})
export class AppModule {}
