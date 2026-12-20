import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import {
  RANKING_ALLOWED_WINNER_COUNTS,
  RANKING_CRITERION_TYPES,
  RANKING_DESCRIPTION_MAX_LENGTH,
  RANKING_TITLE_MAX_LENGTH,
  type RankingCriterionType,
} from '../../constants/ranking-constants';

export class RankingRewardItemInputDto {
  @ApiProperty({ example: 12 })
  @IsInt()
  @Min(1)
  itemId: number;

  @ApiProperty({ example: 1, default: 1 })
  @IsInt()
  @Min(1)
  @Max(100)
  quantity: number;
}

export class RankingRewardPlaceInputDto {
  @ApiProperty({ enum: [1, 2, 3], example: 1 })
  @IsInt()
  @IsIn([1, 2, 3])
  place: number;

  @ApiPropertyOptional({ example: 100, default: 0 })
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000)
  currencyAmount?: number;

  @ApiPropertyOptional({ type: [RankingRewardItemInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => RankingRewardItemInputDto)
  items?: RankingRewardItemInputDto[];
}

export class CreateRankingRaceDto {
  @ApiProperty({ example: 'Wyścig po 500 monet' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(RANKING_TITLE_MAX_LENGTH)
  title: string;

  @ApiPropertyOptional({ example: 'Pierwsza osoba, która zdobędzie 500 waluty wygrywa.' })
  @IsOptional()
  @IsString()
  @MaxLength(RANKING_DESCRIPTION_MAX_LENGTH)
  description?: string | null;

  @ApiProperty({ enum: RANKING_CRITERION_TYPES })
  @IsString()
  @IsIn(RANKING_CRITERION_TYPES)
  criterionType: RankingCriterionType;

  @ApiPropertyOptional({ example: 500 })
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  targetValue?: number | null;

  @ApiPropertyOptional({ example: 3 })
  @IsOptional()
  @IsInt()
  @Min(1)
  targetRankId?: number | null;

  @ApiProperty({ enum: RANKING_ALLOWED_WINNER_COUNTS, default: 1 })
  @IsInt()
  @IsIn(RANKING_ALLOWED_WINNER_COUNTS)
  winnerCount: number;

  @ApiPropertyOptional({ example: '2026-12-25T10:00:00.000Z' })
  @IsOptional()
  @IsDateString()
  scheduledStartAt?: string | null;

  @ApiPropertyOptional({ example: '2027-01-10T23:59:00.000Z' })
  @IsOptional()
  @IsDateString()
  endsAt?: string | null;

  @ApiProperty({ type: [RankingRewardPlaceInputDto] })
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => RankingRewardPlaceInputDto)
  rewards: RankingRewardPlaceInputDto[];
}

export class UpdateRankingRaceDto {
  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(RANKING_TITLE_MAX_LENGTH)
  title?: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @MaxLength(RANKING_DESCRIPTION_MAX_LENGTH)
  description?: string | null;

  @ApiPropertyOptional({ enum: RANKING_CRITERION_TYPES })
  @IsOptional()
  @IsString()
  @IsIn(RANKING_CRITERION_TYPES)
  criterionType?: RankingCriterionType;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(1_000_000)
  targetValue?: number | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsInt()
  @Min(1)
  targetRankId?: number | null;

  @ApiPropertyOptional({ enum: RANKING_ALLOWED_WINNER_COUNTS })
  @IsOptional()
  @IsInt()
  @IsIn(RANKING_ALLOWED_WINNER_COUNTS)
  winnerCount?: number;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  scheduledStartAt?: string | null;

  @ApiPropertyOptional()
  @IsOptional()
  @IsDateString()
  endsAt?: string | null;

  @ApiPropertyOptional({ type: [RankingRewardPlaceInputDto] })
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(3)
  @ValidateNested({ each: true })
  @Type(() => RankingRewardPlaceInputDto)
  rewards?: RankingRewardPlaceInputDto[];
}

export class FinishRankingRaceDto {
  @ApiProperty({ example: true })
  @IsBoolean()
  awardRewards: boolean;
}
