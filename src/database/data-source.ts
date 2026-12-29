import 'dotenv/config';
import { join } from 'node:path';
import { DataSource } from 'typeorm';

import { AccountEntity } from './entities/account.entity';
import { AuthTokenEntity } from './entities/auth-token.entity';
import { AvatarEntity } from './entities/avatar.entity';
import { BadgeEntity } from './entities/badge.entity';
import { BadgeTierEntity } from './entities/badge-tier.entity';
import { DriveEntity } from './entities/drive.entity';
import { GroupAttachmentEntity } from './entities/group-attachment.entity';
import { ItemGiftEntity } from './entities/item-gift.entity';
import { EnrollmentEntity } from './entities/enrollment.entity';
import { GroupEntity } from './entities/group.entity';
import { HiddenGroupEntity } from './entities/hidden-group.entity';
import { OrganizationEntity } from './entities/organization.entity';
import { RankEntity } from './entities/rank.entity';
import { UserEntity } from './entities/user.entity';
import { ShopListingBadgePromotionEntity } from './entities/shop-listing-badge-promotion.entity';
import { ShopListingRankPromotionEntity } from './entities/shop-listing-rank-promotion.entity';
import { BroadcastEntity } from './entities/broadcast.entity';
import { MaintenanceModeEntity } from './entities/maintenance-mode.entity';
import { SystemDocumentEntity } from './entities/system-document.entity';
import { PatchNoteEntity } from './entities/patch-note.entity';
import { FaqEntity } from './entities/faq.entity';
import { OrganizationLogEntity } from './entities/organization-log.entity';
import { RankingRaceEntity } from './entities/ranking-race.entity';
import { RankingRaceRewardEntity } from './entities/ranking-race-reward.entity';
import { RankingRaceRewardItemEntity } from './entities/ranking-race-reward-item.entity';
import { RankingRaceResultEntity } from './entities/ranking-race-result.entity';
import { HttpRequestStatsEntity } from './entities/http-request-stats.entity';
import { UserDailyActivityEntity } from './entities/user-daily-activity.entity';
import { UserBroadcastStatusEntity } from './entities/user-broadcast-status.entity';
import { resolvePostgresSslOption } from './postgres-ssl.config';
import { assertDatabaseEnv } from '../validate-env';

assertDatabaseEnv();

const parsedPort = Number.parseInt(process.env.DATABASE_PORT ?? '', 10);
if (!Number.isFinite(parsedPort)) {
  throw new Error('DATABASE_PORT must be a valid integer');
}

const ssl = resolvePostgresSslOption((key) => process.env[key]);

const isTypeScriptContext = __filename.endsWith('.ts');

/**
 * CLI-only DataSource for `typeorm migration:*` (Nest bootstraps TypeORM separately via DatabaseModule).
 */
export default new DataSource({
  type: 'postgres',
  host: process.env.DATABASE_HOST,
  port: parsedPort,
  username: process.env.DATABASE_USER,
  password: process.env.DATABASE_PASSWORD,
  database: process.env.DATABASE_NAME,
  ssl: ssl === false ? undefined : ssl,
  entities: [
    UserEntity,
    AuthTokenEntity,
    AvatarEntity,
    AccountEntity,
    OrganizationEntity,
    GroupEntity,
    HiddenGroupEntity,
    EnrollmentEntity,
    DriveEntity,
    GroupAttachmentEntity,
    ItemGiftEntity,
    BadgeEntity,
    BadgeTierEntity,
    RankEntity,
    ShopListingBadgePromotionEntity,
    ShopListingRankPromotionEntity,
    BroadcastEntity,
    UserBroadcastStatusEntity,
    MaintenanceModeEntity,
    SystemDocumentEntity,
    PatchNoteEntity,
    FaqEntity,
    OrganizationLogEntity,
    RankingRaceEntity,
    RankingRaceRewardEntity,
    RankingRaceRewardItemEntity,
    RankingRaceResultEntity,
    HttpRequestStatsEntity,
    UserDailyActivityEntity,
  ],
  migrations: [join(__dirname, 'migrations', isTypeScriptContext ? '*.ts' : '*.js')],
  synchronize: false,
});
