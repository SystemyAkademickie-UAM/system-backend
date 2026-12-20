import { ApiProperty } from '@nestjs/swagger';
import { IsBoolean, IsNotEmpty, IsString, MaxLength } from 'class-validator';

const STAGE_TEMPLATE_MAX_CSV_BYTES = 2_000_000;

export class StageTemplatePreviewDto {
  @ApiProperty({ description: 'Raw CSV content separated with semicolons (;).' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(STAGE_TEMPLATE_MAX_CSV_BYTES)
  csvContent: string;
}

export class StageTemplateApplyDto {
  @ApiProperty({ description: 'Raw CSV content separated with semicolons (;).' })
  @IsString()
  @IsNotEmpty()
  @MaxLength(STAGE_TEMPLATE_MAX_CSV_BYTES)
  csvContent: string;

  @ApiProperty({
    description: 'When true, activities present only in the CSV are created on the stage (currency 0) before granting completions.',
  })
  @IsBoolean()
  createMissingActivities: boolean;
}
