import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { AdminGroupTemplatesRetentionService } from './admin-group-templates-retention.service';

/**
 * Periodically purges expired public gallery templates according to
 * per-organization retention settings.
 */
@Injectable()
export class AdminGroupTemplatesSchedulerService {
  private readonly logger = new Logger(AdminGroupTemplatesSchedulerService.name);
  private isPurgeRunning = false;

  constructor(private readonly retentionService: AdminGroupTemplatesRetentionService) {}

  /** Evaluates template retention policies every minute and deletes expired public templates. */
  @Cron(CronExpression.EVERY_MINUTE)
  async handleScheduledPurge(): Promise<void> {
    if (this.isPurgeRunning) {
      return;
    }
    this.isPurgeRunning = true;
    try {
      await this.retentionService.purgeExpiredTemplates();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      this.logger.error(`Scheduled template gallery purge failed: ${message}`);
    } finally {
      this.isPurgeRunning = false;
    }
  }
}
