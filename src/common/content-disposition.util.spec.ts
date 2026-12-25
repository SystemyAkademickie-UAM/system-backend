import { buildContentDisposition } from './content-disposition.util';

describe('buildContentDisposition', () => {
  it.each([
    'report (final)\'*.csv',
    'say "hi".csv',
    'a\\b.csv',
    'raport-grupa-efef-2026-12-14.pdf',
  ])('round-trips %j through both parameters', (filename) => {
    const header = buildContentDisposition(filename);
    const parsed = parseContentDisposition(header);
    expect(parsed.filename).toBe(filename);
    expect(parsed.extended).toBe(filename);
  });

  it('percent-encodes quotes, spaces, and RFC 8187 delimiters in filename*', () => {
    const header = buildContentDisposition('report (1)\'*.csv');
    expect(header).toContain('filename="report (1)\'*.csv"');
    expect(header).toContain("filename*=UTF-8''report%20%281%29%27%2A.csv");
    expect(header.split("filename*=UTF-8''")[1]).not.toMatch(/['()*]/);
  });

  it('keeps Polish letters in filename* and replaces them in the ASCII fallback', () => {
    const filename = 'raport-grupa-łódź-2026-12-14.pdf';
    const header = buildContentDisposition(filename);
    const parsed = parseContentDisposition(header);
    expect(parsed.extended).toBe(filename);
    expect(parsed.filename).toBe(filename.replace(/[^\x20-\x7E]/g, '_'));
    expect(parsed.filename).not.toBe(filename);
  });

  it('keeps attachment as the default disposition and accepts inline', () => {
    expect(buildContentDisposition('notes.pdf').startsWith('attachment;')).toBe(true);
    expect(buildContentDisposition('notes.pdf', 'inline').startsWith('inline;')).toBe(true);
  });
});

function parseContentDisposition(header: string): { filename: string; extended: string } {
  const quoted = /filename="((?:\\.|[^"\\])*)"/.exec(header);
  const star = /filename\*=UTF-8''([^;\s]+)/.exec(header);
  if (quoted === null || star === null) {
    throw new Error(`unparsed disposition: ${header}`);
  }
  return {
    filename: quoted[1].replace(/\\(.)/g, '$1'),
    extended: decodeRfc8187(star[1]),
  };
}

function decodeRfc8187(value: string): string {
  const bytes: number[] = [];
  for (let index = 0; index < value.length; index += 1) {
    if (value[index] === '%') {
      bytes.push(Number.parseInt(value.slice(index + 1, index + 3), 16));
      index += 2;
      continue;
    }
    bytes.push(value.charCodeAt(index));
  }
  return Buffer.from(bytes).toString('utf8');
}
