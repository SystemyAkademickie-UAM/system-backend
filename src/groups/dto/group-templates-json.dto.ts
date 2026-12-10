import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsEnum,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';

import { MAX_IMPORT_TEMPLATES_COUNT } from '../group-templates/group-templates-json.validator';
import { GroupTemplateScope } from './group-templates-crud.dto';

export enum ImportGroupTemplateVisibilityMode {
  PRIVATE = 'private',
  PRESERVE = 'preserve',
  PUBLIC = 'public',
}

export enum ImportGroupTemplateDuplicateStrategy {
  RENAME = 'rename',
  SKIP = 'skip',
}

export class ExportGroupTemplatesQueryDto {
  @IsOptional()
  @IsEnum(GroupTemplateScope)
  scope?: GroupTemplateScope = GroupTemplateScope.PUBLIC;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    if (value === true || value === 'true') {
      return true;
    }
    if (value === false || value === 'false') {
      return false;
    }
    return undefined;
  })
  @IsBoolean()
  favoritesOnly?: boolean;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === undefined || value === null || value === '') {
      return undefined;
    }
    const rawItems = Array.isArray(value)
      ? value.flatMap((entry) => String(entry).split(','))
      : String(value).split(',');
    return rawItems
      .map((entry) => entry.trim())
      .filter((entry) => entry.length > 0)
      .map((entry) => Number(entry));
  })
  @IsArray()
  @ArrayMaxSize(MAX_IMPORT_TEMPLATES_COUNT)
  @IsInt({ each: true })
  @Min(1, { each: true })
  ids?: number[];
}

export class ImportGroupTemplateEntryDto {
  @Transform(({ value }) => (value === undefined || value === null ? undefined : String(value).trim()))
  @IsString()
  @MinLength(1)
  @MaxLength(200)
  name: string;

  @IsOptional()
  @ValidateIf((_, value) => value !== null)
  @IsString()
  @MaxLength(2000)
  description?: string | null;

  @IsOptional()
  @IsBoolean()
  isPublic?: boolean;

  @IsObject()
  data: Record<string, unknown>;
}

export class ImportGroupTemplatesDto {
  /** Optional when using `maq_auth` cookie (browser clients). */
  @IsOptional()
  @IsString()
  auth?: string;

  @IsOptional()
  @IsString()
  format?: string;

  @IsOptional()
  @IsInt()
  formatVersion?: number;

  @IsOptional()
  @IsEnum(ImportGroupTemplateVisibilityMode)
  visibilityMode?: ImportGroupTemplateVisibilityMode = ImportGroupTemplateVisibilityMode.PRIVATE;

  @IsOptional()
  @IsEnum(ImportGroupTemplateDuplicateStrategy)
  duplicateStrategy?: ImportGroupTemplateDuplicateStrategy =
    ImportGroupTemplateDuplicateStrategy.RENAME;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(MAX_IMPORT_TEMPLATES_COUNT)
  @ValidateNested({ each: true })
  @Type(() => ImportGroupTemplateEntryDto)
  templates: ImportGroupTemplateEntryDto[];
}
