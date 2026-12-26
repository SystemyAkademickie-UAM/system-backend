import {
  buildAttachmentMarkdown,
  decodeMultipartOriginalFilename,
  detectGroupAttachment,
  escapeMarkdownLabel,
  sanitizeOriginalFilename,
} from './group-attachment-file-validation';

const PNG_BYTES = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00]);
const JPEG_BYTES = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]);
const GIF87_BYTES = Buffer.from('GIF87a........');
const GIF89_BYTES = Buffer.from('GIF89a........');
const WEBP_BYTES = Buffer.concat([
  Buffer.from('RIFF'),
  Buffer.from([0x10, 0x00, 0x00, 0x00]),
  Buffer.from('WEBP'),
  Buffer.from('VP8 '),
]);
const PDF_BYTES = Buffer.from('%PDF-1.4\n%EOF\n');
const ZIP_BYTES = Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00, 0x00, 0x00]);
const EMPTY_ZIP_BYTES = Buffer.from([0x50, 0x4b, 0x05, 0x06, 0x00, 0x00, 0x00, 0x00]);
const TEXT_BYTES = Buffer.from('Zażółć gęślą jaźń\n', 'utf8');
const SVG_BYTES = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>', 'utf8');
const HTML_BYTES = Buffer.from('<!DOCTYPE html><html><body>x</body></html>', 'utf8');
const EXE_BYTES = Buffer.from([0x4d, 0x5a, 0x90, 0x00, 0x03, 0x00]);
const BINARY_TXT_BYTES = Buffer.from([0x68, 0x69, 0x00, 0x74, 0x68, 0x65, 0x72, 0x65]);

describe('detectGroupAttachment', () => {
  it.each([
    ['photo.png', PNG_BYTES, 'png', 'image/png'],
    ['photo.jpg', JPEG_BYTES, 'jpg', 'image/jpeg'],
    ['photo.jpeg', JPEG_BYTES, 'jpeg', 'image/jpeg'],
    ['anim.gif', GIF87_BYTES, 'gif', 'image/gif'],
    ['anim.gif', GIF89_BYTES, 'gif', 'image/gif'],
    ['pic.webp', WEBP_BYTES, 'webp', 'image/webp'],
    ['notes.pdf', PDF_BYTES, 'pdf', 'application/pdf'],
    ['readme.txt', TEXT_BYTES, 'txt', 'text/plain; charset=utf-8'],
    ['table.csv', TEXT_BYTES, 'csv', 'text/csv; charset=utf-8'],
    ['notes.md', TEXT_BYTES, 'md', 'text/markdown; charset=utf-8'],
    ['pack.zip', ZIP_BYTES, 'zip', 'application/zip'],
    ['empty.zip', EMPTY_ZIP_BYTES, 'zip', 'application/zip'],
    [
      'doc.docx',
      ZIP_BYTES,
      'docx',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    ],
    [
      'sheet.xlsx',
      ZIP_BYTES,
      'xlsx',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    ],
    [
      'slides.pptx',
      ZIP_BYTES,
      'pptx',
      'application/vnd.openxmlformats-officedocument.presentationml.presentation',
    ],
    ['doc.odt', ZIP_BYTES, 'odt', 'application/vnd.oasis.opendocument.text'],
    ['sheet.ods', ZIP_BYTES, 'ods', 'application/vnd.oasis.opendocument.spreadsheet'],
    ['slides.odp', ZIP_BYTES, 'odp', 'application/vnd.oasis.opendocument.presentation'],
  ] as const)('accepts %s', (filename, bytes, extension, mimeType) => {
    expect(detectGroupAttachment(filename, bytes)).toEqual({
      ok: true,
      extension,
      mimeType,
    });
  });

  it.each([
    ['icon.svg', SVG_BYTES],
    ['page.html', HTML_BYTES],
    ['page.htm', HTML_BYTES],
    ['run.exe', EXE_BYTES],
    ['script.js', TEXT_BYTES],
    ['run.sh', TEXT_BYTES],
    ['run.bat', TEXT_BYTES],
  ])('rejects blocked name %s', (filename, bytes) => {
    expect(detectGroupAttachment(filename, bytes)).toEqual({
      ok: false,
      code: 'unsupported_file_type',
    });
  });

  it('rejects SVG renamed to png', () => {
    expect(detectGroupAttachment('icon.png', SVG_BYTES)).toEqual({
      ok: false,
      code: 'unsupported_file_type',
    });
  });

  it('rejects HTML renamed to txt', () => {
    expect(detectGroupAttachment('notes.txt', HTML_BYTES)).toEqual({
      ok: false,
      code: 'unsupported_file_type',
    });
  });

  it('rejects a PDF whose bytes are JPEG', () => {
    expect(detectGroupAttachment('notes.pdf', JPEG_BYTES)).toEqual({
      ok: false,
      code: 'unsupported_file_type',
    });
  });

  it('rejects binary txt with a NUL byte', () => {
    expect(detectGroupAttachment('notes.txt', BINARY_TXT_BYTES)).toEqual({
      ok: false,
      code: 'unsupported_file_type',
    });
  });

  it('rejects invalid UTF-8 txt', () => {
    expect(detectGroupAttachment('notes.txt', Buffer.from([0xff, 0xfe, 0xfd]))).toEqual({
      ok: false,
      code: 'unsupported_file_type',
    });
  });

  it('rejects an executable renamed to zip', () => {
    expect(detectGroupAttachment('pack.zip', EXE_BYTES)).toEqual({
      ok: false,
      code: 'unsupported_file_type',
    });
  });
});

describe('sanitizeOriginalFilename', () => {
  it('keeps a plain basename', () => {
    expect(sanitizeOriginalFilename('Sylabus.pdf')).toBe('Sylabus.pdf');
  });

  it('strips directories, quotes, and control characters', () => {
    expect(sanitizeOriginalFilename('..\\folder/"Sylabus\n.pdf"')).toBe('Sylabus.pdf');
  });

  it('trims to 255 characters', () => {
    const longName = `${'a'.repeat(300)}.pdf`;
    expect(sanitizeOriginalFilename(longName)).toHaveLength(255);
  });

  it('falls back when nothing usable remains', () => {
    expect(sanitizeOriginalFilename('""')).toBe('file');
  });
});

describe('markdown helpers', () => {
  it('escapes label brackets and parentheses', () => {
    expect(escapeMarkdownLabel('a[b](c)')).toBe('a\\[b\\]\\(c\\)');
  });

  it('builds an image snippet without the extension', () => {
    expect(buildAttachmentMarkdown({
      originalFilename: 'wykres.png',
      mimeType: 'image/png',
      url: '/attachments/9a1b',
    })).toBe('![wykres](/attachments/9a1b)');
  });

  it('keeps Cyrillic characters in an image markdown label', () => {
    expect(buildAttachmentMarkdown({
      originalFilename: 'Знімок екрана.png',
      mimeType: 'image/png',
      url: '/attachments/9a1b',
    })).toBe('![Знімок екрана](/attachments/9a1b)');
  });

  it('builds a file link with the original filename', () => {
    expect(buildAttachmentMarkdown({
      originalFilename: 'Sylabus.pdf',
      mimeType: 'application/pdf',
      url: '/attachments/3f0c',
    })).toBe('[Sylabus.pdf](/attachments/3f0c)');
  });
});

describe('decodeMultipartOriginalFilename', () => {
  it.each([
    'Знімок екрана.png',
    'Łódź.pdf',
    'notes.pdf',
  ])('keeps an already decoded name %j', (filename) => {
    expect(decodeMultipartOriginalFilename(filename)).toBe(filename);
    expect(sanitizeOriginalFilename(filename)).toBe(filename);
  });

  it.each([
    'Знімок екрана.png',
    'Łódź.pdf',
  ])('recovers a latin1-decoded UTF-8 name %j', (filename) => {
    const mojibake = Buffer.from(filename, 'utf8').toString('latin1');
    expect(decodeMultipartOriginalFilename(mojibake)).toBe(filename);
    expect(sanitizeOriginalFilename(mojibake)).toBe(filename);
  });
});
