import { Injectable, PayloadTooLargeException } from '@nestjs/common';

import {
  REPORT_PDF_MAX_STUDENTS,
  REPORT_PDF_TOO_MANY_STUDENTS_MESSAGE,
} from '../../constants/group-report-constants';
import type { GroupGamificationReport, GroupShopReport } from '../group-gamification-report.types';
import type { GroupReportStatistics } from './group-report-statistics';
import { buildReportDocument } from './report-pdf.content';
import {
  parseGamificationPdfFilters,
  type GamificationPdfFilterInput,
} from './report-pdf.filters';
import {
  REPORT_FONT_BOLD,
  REPORT_FONT_REGULAR,
  reportFontFile,
  reportFontsAreInside,
} from './report-pdf.fonts';
import { ReportLang } from './report-format';
import { REPORT_TYPE_GAMIFICATION, type ReportType } from './report-types';

interface PdfFontFiles {
  readonly normal: string;
  readonly bold: string;
  readonly italics: string;
  readonly bolditalics: string;
}

interface PdfDocumentStream {
  on(event: 'data', listener: (chunk: Buffer) => void): void;
  on(event: 'end', listener: () => void): void;
  on(event: 'error', listener: (error: Error) => void): void;
  end(): void;
}

interface PdfPrinterInstance {
  createPdfKitDocument(definition: object): PdfDocumentStream;
}

interface PdfPrinterConstructor {
  new (fonts: Record<string, PdfFontFiles>): PdfPrinterInstance;
}

// pdfmake 0.2 is the CommonJS build this Nest app and Jest can load.
// 0.3 depends on fontkit 3, which is ESM and uses import.meta, so Jest cannot require it.
// Context7 was not available; the constructor shape is pdfmake's src/printer.js.
const PdfPrinter = require('pdfmake') as PdfPrinterConstructor;

let printer: PdfPrinterInstance | undefined;

export interface RenderPdfInput {
  readonly type: ReportType;
  readonly model: object;
  readonly lang: ReportLang;
  readonly filters?: GamificationPdfFilterInput;
  readonly shop?: GroupShopReport;
  readonly statistics?: GroupReportStatistics;
}

/**
 * Renders a report PDF from the same model the other formats use.
 * The document definition is built synchronously; pdfmake streams the bytes.
 */
@Injectable()
export class ReportPdfService {
  async render(input: RenderPdfInput): Promise<Buffer> {
    const students = (input.model as { students?: unknown }).students;
    if (Array.isArray(students) && students.length > REPORT_PDF_MAX_STUDENTS) {
      throw new PayloadTooLargeException(REPORT_PDF_TOO_MANY_STUDENTS_MESSAGE);
    }
    const filters = input.type === REPORT_TYPE_GAMIFICATION
      ? parseGamificationPdfFilters(input.model as GroupGamificationReport, input.filters ?? {})
      : undefined;
    const definition = buildReportDocument({
      type: input.type,
      lang: input.lang,
      model: input.model,
      filters,
      shop: input.shop,
      statistics: input.statistics,
    });
    return collectPdf(getPrinter().createPdfKitDocument(definition));
  }
}

function getPrinter(): PdfPrinterInstance {
  if (printer !== undefined) {
    return printer;
  }
  const regular = reportFontFile(REPORT_FONT_REGULAR);
  const bold = reportFontFile(REPORT_FONT_BOLD);
  if (!reportFontsAreInside(regular) || !reportFontsAreInside(bold)) {
    throw new Error('Report fonts must live in assets/fonts');
  }
  printer = new PdfPrinter({
    Roboto: {
      normal: regular,
      bold,
      italics: regular,
      bolditalics: bold,
    },
  });
  return printer;
}

function collectPdf(document: PdfDocumentStream): Promise<Buffer> {
  const chunks: Buffer[] = [];
  return new Promise((resolve, reject) => {
    document.on('data', (chunk) => {
      chunks.push(Buffer.from(chunk));
    });
    document.on('end', () => {
      resolve(Buffer.concat(chunks));
    });
    document.on('error', reject);
    document.end();
  });
}
