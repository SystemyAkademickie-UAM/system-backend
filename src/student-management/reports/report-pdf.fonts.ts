import { existsSync } from 'fs';
import { join, resolve, sep } from 'path';

const REGULAR_FILE = 'Roboto-Regular.ttf';
const BOLD_FILE = 'Roboto-Bold.ttf';
const LICENSE_FILE = 'LICENSE';

/** Directory that holds the embedded report fonts. Works from `src` (tests) and from `dist`. */
export function resolveReportFontsDirectory(): string {
  const fromModule = join(__dirname, '..', '..', '..', 'assets', 'fonts');
  if (existsSync(join(fromModule, REGULAR_FILE))) {
    return fromModule;
  }
  const fromCwd = join(process.cwd(), 'assets', 'fonts');
  if (existsSync(join(fromCwd, REGULAR_FILE))) {
    return fromCwd;
  }
  throw new Error('Report fonts were not found in assets/fonts');
}

export function reportFontFile(name: string): string {
  return join(resolveReportFontsDirectory(), name);
}

export function reportFontsAreInside(filePath: string): boolean {
  const directory = resolve(resolveReportFontsDirectory());
  const resolved = resolve(filePath);
  return resolved === directory || resolved.startsWith(`${directory}${sep}`);
}

export const REPORT_FONT_REGULAR = REGULAR_FILE;
export const REPORT_FONT_BOLD = BOLD_FILE;
export const REPORT_FONT_LICENSE = LICENSE_FILE;
