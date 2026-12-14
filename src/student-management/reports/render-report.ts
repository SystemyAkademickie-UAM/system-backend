import { NotImplementedException } from '@nestjs/common';

import {
  LEGACY_COMPLETIONS_REPORT_BASENAME,
  LEGACY_GAMIFICATION_REPORT_PREFIX,
  LEGACY_PARTICIPANT_REPORT_BASENAME,
  LEGACY_SHOP_REPORT_PREFIX,
  LEGACY_STAGE_REPORT_BASENAME,
  REPORT_CONTENT_TYPE_CSV,
  REPORT_CONTENT_TYPE_JSON,
  REPORT_CONTENT_TYPE_XML,
  REPORT_PDF_NOT_IMPLEMENTED_MESSAGE,
  REPORT_PRETTY_INDENT_SPACES,
} from '../../constants/group-report-constants';
import { renderCompletionsCsv } from './completion-report-csv';
import type { CompletionMatrixReport } from './completion-report.types';
import { ReportFormat, ReportLang } from './report-format';
import {
  REPORT_TYPE_COMPLETIONS,
  REPORT_TYPE_GAMIFICATION,
  REPORT_TYPE_PARTICIPANT,
  REPORT_TYPE_SHOP,
  REPORT_TYPE_STAGE,
  type ReportType,
} from './report-types';
import { serializeReportXml } from './report-xml.util';

/** One rendered report body plus the headers the controller should apply. */
export interface RenderedReport {
  readonly body: string | object;
  readonly contentType: string;
  readonly attachment: boolean;
  readonly filename?: string;
}

/** Options that do not change the assembled model. */
export interface RenderReportOptions {
  readonly publicGroupId: number;
  readonly lang: ReportLang;
  readonly download: boolean;
  /** Gamification and shop CSV stay on their existing renderers so the bytes do not drift. */
  readonly renderCsv?: (model: object) => string;
}

/**
 * Renders one already-loaded report model.
 * CSV, XML, and PDF are attachments. JSON is inline unless `download` is set.
 * PDF throws 501 until the PDF unit replaces this branch.
 */
export function renderReport(
  type: ReportType,
  model: object,
  format: ReportFormat,
  options: RenderReportOptions,
): RenderedReport {
  if (format === ReportFormat.Pdf) {
    throw new NotImplementedException(REPORT_PDF_NOT_IMPLEMENTED_MESSAGE);
  }
  const filename = legacyReportFilename(type, options.publicGroupId, format);
  if (format === ReportFormat.Csv) {
    return {
      body: csvBody(type, model, options),
      contentType: REPORT_CONTENT_TYPE_CSV,
      attachment: true,
      filename,
    };
  }
  if (format === ReportFormat.Xml) {
    return {
      body: serializeReportXml(type, model),
      contentType: REPORT_CONTENT_TYPE_XML,
      attachment: true,
      filename,
    };
  }
  if (options.download) {
    return {
      body: JSON.stringify(model, null, REPORT_PRETTY_INDENT_SPACES),
      contentType: REPORT_CONTENT_TYPE_JSON,
      attachment: true,
      filename,
    };
  }
  return {
    body: model,
    contentType: REPORT_CONTENT_TYPE_JSON,
    attachment: false,
  };
}

function csvBody(type: ReportType, model: object, options: RenderReportOptions): string {
  if (type === REPORT_TYPE_GAMIFICATION || type === REPORT_TYPE_SHOP) {
    if (options.renderCsv === undefined) {
      throw new Error(`CSV renderer missing for ${type}`);
    }
    return options.renderCsv(model);
  }
  return renderCompletionsCsv(model as CompletionMatrixReport);
}

function legacyReportFilename(type: ReportType, publicGroupId: number, format: ReportFormat): string {
  const extension = format;
  switch (type) {
    case REPORT_TYPE_COMPLETIONS:
      return `${LEGACY_COMPLETIONS_REPORT_BASENAME}.${extension}`;
    case REPORT_TYPE_STAGE:
      return `${LEGACY_STAGE_REPORT_BASENAME}.${extension}`;
    case REPORT_TYPE_PARTICIPANT:
      return `${LEGACY_PARTICIPANT_REPORT_BASENAME}.${extension}`;
    case REPORT_TYPE_GAMIFICATION:
      return `${LEGACY_GAMIFICATION_REPORT_PREFIX}${publicGroupId}.${extension}`;
    case REPORT_TYPE_SHOP:
      return `${LEGACY_SHOP_REPORT_PREFIX}${publicGroupId}.${extension}`;
    default: {
      const unexpected: never = type;
      return unexpected;
    }
  }
}
