import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class StatisticsRangeDto {
  @ApiProperty()
  from: string;

  @ApiProperty()
  to: string;

  @ApiProperty()
  timezone: string;

  @ApiPropertyOptional({ nullable: true })
  semester: string | null;

  @ApiPropertyOptional({ nullable: true })
  organizationId: number | null;
}

export class StatisticsRequirementsResponseDto {
  @ApiProperty()
  generatedAt: string;

  @ApiProperty({ type: StatisticsRangeDto })
  range: StatisticsRangeDto;

  @ApiProperty({ description: 'Availability, performance, and adoption blocks' })
  availability: Record<string, unknown>;

  @ApiProperty()
  performance: Record<string, unknown>;

  @ApiProperty()
  adoption: Record<string, unknown>;

  @ApiProperty()
  coverage: Record<string, unknown>;
}

export class StatisticsOverviewResponseDto {
  @ApiProperty()
  generatedAt: string;

  @ApiProperty({ type: StatisticsRangeDto })
  range: StatisticsRangeDto;

  @ApiProperty()
  totals: Record<string, unknown>;

  @ApiProperty()
  activeUsers: Record<string, unknown>;

  @ApiProperty()
  signIns: Record<string, unknown>;

  @ApiProperty()
  gamification: Record<string, unknown>;

  @ApiProperty()
  requests: Record<string, unknown>;

  @ApiProperty()
  storage: Record<string, unknown>;

  @ApiProperty()
  backup: Record<string, unknown>;
}

export class StatisticsActivityResponseDto {
  @ApiProperty()
  generatedAt: string;

  @ApiProperty({ type: StatisticsRangeDto })
  range: StatisticsRangeDto;

  @ApiProperty()
  granularity: string;

  @ApiProperty()
  totals: Record<string, unknown>;

  @ApiProperty()
  snapshot: Record<string, unknown>;

  @ApiProperty({ type: 'array' })
  series: Record<string, unknown>[];
}

export class StatisticsPerformanceResponseDto {
  @ApiProperty()
  generatedAt: string;

  @ApiProperty({ type: StatisticsRangeDto })
  range: StatisticsRangeDto;

  @ApiProperty()
  summary: Record<string, unknown>;

  @ApiProperty({ type: 'array' })
  series: Record<string, unknown>[];

  @ApiProperty({ type: 'array' })
  slowestRoutes: Record<string, unknown>[];
}

export class StatisticsTeachersResponseDto {
  @ApiProperty()
  generatedAt: string;

  @ApiProperty()
  total: number;

  @ApiProperty()
  limit: number;

  @ApiProperty()
  offset: number;

  @ApiProperty({ type: 'array' })
  items: Record<string, unknown>[];
}

export class StatisticsOrganizationsResponseDto {
  @ApiProperty()
  generatedAt: string;

  @ApiProperty()
  total: number;

  @ApiProperty()
  limit: number;

  @ApiProperty()
  offset: number;

  @ApiProperty({ type: 'array' })
  items: Record<string, unknown>[];
}

export class StatisticsSystemResponseDto {
  @ApiProperty()
  generatedAt: string;

  @ApiProperty()
  process: Record<string, unknown>;

  @ApiProperty()
  domain: Record<string, unknown>;

  @ApiProperty()
  database: Record<string, unknown>;

  @ApiProperty()
  backup: Record<string, unknown>;

  @ApiProperty()
  logs: Record<string, unknown>;

  @ApiProperty()
  collector: Record<string, unknown>;
}
