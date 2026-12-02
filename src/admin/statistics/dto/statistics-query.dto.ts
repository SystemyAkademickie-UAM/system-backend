import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';

import {
  STATISTICS_GRANULARITY_BUCKET,
  STATISTICS_GRANULARITY_DAY,
  STATISTICS_GRANULARITY_HOUR,
  STATISTICS_MIN_STUDENTS_QUERY_MAX,
  STATISTICS_ORDER_ASC,
  STATISTICS_ORDER_DESC,
  STATISTICS_PAGE_LIMIT_MAX,
  STATISTICS_QUERY_INSTANT_PATTERN,
  STATISTICS_SEMESTER_PATTERN,
  STATISTICS_SORT_ACTIVE_USERS,
  STATISTICS_SORT_GROUPS,
  STATISTICS_SORT_NAME,
  STATISTICS_SORT_STUDENTS,
  STATISTICS_TOP_ROUTES_MAX,
  STATISTICS_TOP_ROUTES_MIN,
} from '../../../constants/statistics-constants';

/** Shared window for every statistics endpoint that accepts a range. */
export class StatisticsRangeQueryDto {
  @IsOptional()
  @Matches(STATISTICS_QUERY_INSTANT_PATTERN)
  from?: string;

  @IsOptional()
  @Matches(STATISTICS_QUERY_INSTANT_PATTERN)
  to?: string;

  @IsOptional()
  @Matches(STATISTICS_SEMESTER_PATTERN)
  semester?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  organizationId?: number;
}

/** Query for the three deployment indicators. */
export class StatisticsRequirementsQueryDto extends StatisticsRangeQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(STATISTICS_MIN_STUDENTS_QUERY_MAX)
  minStudents?: number;
}

/** Query for the response-time chart. */
export class StatisticsPerformanceQueryDto extends StatisticsRangeQueryDto {
  @IsOptional()
  @IsIn([STATISTICS_GRANULARITY_BUCKET, STATISTICS_GRANULARITY_HOUR, STATISTICS_GRANULARITY_DAY])
  granularity?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(STATISTICS_TOP_ROUTES_MIN)
  @Max(STATISTICS_TOP_ROUTES_MAX)
  topRoutes?: number;
}

/** Query for the lecturer adoption table. */
export class StatisticsTeachersQueryDto extends StatisticsRequirementsQueryDto {
  @IsOptional()
  @TransformBoolean()
  @IsBoolean()
  onlyQualifying?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(STATISTICS_PAGE_LIMIT_MAX)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;
}

/** Query for the organization table. */
export class StatisticsOrganizationsQueryDto extends StatisticsRangeQueryDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(STATISTICS_PAGE_LIMIT_MAX)
  limit?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  offset?: number;

  @IsOptional()
  @IsIn([STATISTICS_SORT_ACTIVE_USERS, STATISTICS_SORT_NAME, STATISTICS_SORT_STUDENTS, STATISTICS_SORT_GROUPS])
  sort?: 'activeUsers' | 'name' | 'students' | 'groups';

  @IsOptional()
  @IsIn([STATISTICS_ORDER_ASC, STATISTICS_ORDER_DESC])
  order?: string;

  @IsOptional()
  @TransformBoolean()
  @IsBoolean()
  includeInactive?: boolean;

  @IsOptional()
  @TransformBoolean()
  @IsBoolean()
  includeInternal?: boolean;
}

/** Empty query so unknown parameters are rejected. */
export class StatisticsSystemQueryDto {}

function TransformBoolean(): PropertyDecorator {
  return Transform(({ value }: { value: unknown }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    if (value === true || value === 'true' || value === '1' || value === 1) {
      return true;
    }
    if (value === false || value === 'false' || value === '0' || value === 0) {
      return false;
    }
    return value;
  });
}
