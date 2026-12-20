import { Injectable, Logger } from '@nestjs/common';
import { Cron, CronExpression } from '@nestjs/schedule';

import { RankingEvaluationService } from './ranking-evaluation.service';

@Injectable()
export class RankingSchedulerService {
  private readonly logger = new Logger(RankingSchedulerService.name);
  private running = false;

  constructor(private readonly evaluationService: RankingEvaluationService) {}

  @Cron(CronExpression.EVERY_MINUTE)
  async handleDueRaces(): Promise<void> {
    if (this.running) {
      return;
    }
    this.running = true;
    try {
      await this.evaluationService.reconcileAllDueRaces(new Date());
    } catch (err: unknown) {
      this.logger.error(
        `Ranking scheduler failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    } finally {
      this.running = false;
    }
  }
}
