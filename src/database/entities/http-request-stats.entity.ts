import { Column, Entity, PrimaryColumn } from 'typeorm';

import { ANALYTICS_SCHEMA } from '../../constants/database-schema-constants';
import {
  REQUEST_METRICS_METHOD_MAX_LENGTH,
  REQUEST_METRICS_ROUTE_MAX_LENGTH,
} from '../../constants/statistics-constants';

/**
 * Aggregated HTTP timing for one 5-minute bucket, method, route pattern, and status class.
 */
@Entity({ schema: ANALYTICS_SCHEMA, name: 'http_request_stats' })
export class HttpRequestStatsEntity {
  @PrimaryColumn({ name: 'bucket_start', type: 'timestamptz' })
  bucketStart: Date;

  @PrimaryColumn({ name: 'method', type: 'varchar', length: REQUEST_METRICS_METHOD_MAX_LENGTH })
  method: string;

  @PrimaryColumn({ name: 'route', type: 'varchar', length: REQUEST_METRICS_ROUTE_MAX_LENGTH })
  route: string;

  @PrimaryColumn({ name: 'status_class', type: 'smallint' })
  statusClass: number;

  @Column({ name: 'requests', type: 'integer', default: 0 })
  requests: number;

  @Column({ name: 'total_duration_ms', type: 'bigint', default: 0 })
  totalDurationMs: string;

  @Column({ name: 'max_duration_ms', type: 'integer', default: 0 })
  maxDurationMs: number;

  @Column({ name: 'peak_in_flight', type: 'integer', default: 0 })
  peakInFlight: number;

  @Column({ name: 'distinct_users', type: 'integer', default: 0 })
  distinctUsers: number;

  @Column({ name: 'le_50', type: 'integer', default: 0 })
  le50: number;

  @Column({ name: 'le_100', type: 'integer', default: 0 })
  le100: number;

  @Column({ name: 'le_250', type: 'integer', default: 0 })
  le250: number;

  @Column({ name: 'le_500', type: 'integer', default: 0 })
  le500: number;

  @Column({ name: 'le_1000', type: 'integer', default: 0 })
  le1000: number;

  @Column({ name: 'le_2000', type: 'integer', default: 0 })
  le2000: number;

  @Column({ name: 'gt_2000', type: 'integer', default: 0 })
  gt2000: number;
}
