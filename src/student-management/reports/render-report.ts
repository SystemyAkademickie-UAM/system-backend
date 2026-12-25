import { NotImplementedException } from '@nestjs/common';

import {
  REPORT_CONTENT_TYPE_CSV,
  REPORT_CONTENT_TYPE_JSON,
  REPORT_CONTENT_TYPE_XML,
  REPORT_PDF_NOT_IMPLEMENTED_MESSAGE,
  REPORT_PRETTY_INDENT_SPACES,
} from '../../constants/group-report-constants';
import { renderCompletionsCsv } from './completion-report-csv';
import type { CompletionMatrixReport } from './completion-report.types';
import { buildReportFilename } from './report-filename.util';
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
import { publicReportModel } from './shop-report-public';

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
 * Renders one already-loaded report model as CSV, JSON, or XML.
 * CSV, XML, and a JSON download are attachments. Inline JSON is not.
 * PDF is rendered by ReportPdfService. Calling this function with PDF still throws,
 * so a caller cannot skip that service.
 */
export function renderReport(
  type: ReportType,
  model: object,
  format: ReportFormat,
  options: RenderReportOptions,
): RenderedReport {
  const filename = reportDownloadFilename(type, model, format, options);
  if (format === ReportFormat.Pdf) {
    throw new NotImplementedException(REPORT_PDF_NOT_IMPLEMENTED_MESSAGE);
  }
  const publicModel = publicReportModel(model);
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
      body: serializeReportXml(type, publicModel),
      contentType: REPORT_CONTENT_TYPE_XML,
      attachment: true,
      filename,
    };
  }
  if (options.download) {
    return {
      body: JSON.stringify(publicModel, null, REPORT_PRETTY_INDENT_SPACES),
      contentType: REPORT_CONTENT_TYPE_JSON,
      attachment: true,
      filename,
    };
  }
  return {
    body: publicModel,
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
  return renderCompletionsCsv(model as CompletionMatrixReport, options.lang);
}

/** File name shared by every format, including PDF. */
export function reportDownloadFilename(
  type: ReportType,
  model: object,
  format: ReportFormat,
  options: RenderReportOptions,
): string {
  const record = model as {
    generatedAt?: unknown;
    group?: { id?: unknown; name?: unknown };
    scope?: {
      stage?: { id?: unknown; name?: unknown };
      participant?: { accountId?: unknown; nickname?: unknown; surname?: unknown };
    };
  };
  const generatedAt = typeof record.generatedAt === 'string' ? record.generatedAt : new Date();
  const groupName = typeof record.group?.name === 'string' ? record.group.name : '';
  const groupId = typeof record.group?.id === 'number' ? record.group.id : options.publicGroupId;
  const stage = record.scope?.stage;
  const participant = record.scope?.participant;
  return buildReportFilename({
    lang: options.lang,
    type,
    groupName,
    groupId,
    generatedAt,
    extension: format,
    extra: {
      stageName: typeof stage?.name === 'string' ? stage.name : undefined,
      stageId: typeof stage?.id === 'number' ? stage.id : undefined,
      nickname: typeof participant?.nickname === 'string' ? participant.nickname : undefined,
      surname: typeof participant?.surname === 'string' ? participant.surname : undefined,
      participantId: typeof participant?.accountId === 'number' ? participant.accountId : undefined,
    },
  });
}
