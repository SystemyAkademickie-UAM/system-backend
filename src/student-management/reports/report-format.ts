/** Download format for every group report. */
export enum ReportFormat {
  Csv = 'csv',
  Json = 'json',
  Xml = 'xml',
  Pdf = 'pdf',
}

/** Language used for file names and PDF copy. Polish is the default. */
export enum ReportLang {
  Pl = 'pl',
  En = 'en',
}

/**
 * `download=1` sends JSON as a pretty-printed attachment.
 * Any other present value is rejected by `ParseEnumPipe`.
 */
export enum ReportDownloadFlag {
  On = '1',
}
