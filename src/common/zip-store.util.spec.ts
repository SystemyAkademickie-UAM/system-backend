import { ZipStore } from './zip-store.util';

const ZIP_LOCAL_TIME_OFFSET = 10;
const ZIP_LOCAL_DATE_OFFSET = 12;
const SAMPLE_NAME = 'sample.csv';
const SAMPLE_BODY = 'a;b\r\n';
const SAMPLE_MODIFIED_AT = new Date('2026-12-25T10:13:00.000Z');
const WARSAW_TIME_ZONE = 'Europe/Warsaw';
const DOS_YEAR_BASE = 1980;

describe('ZipStore', () => {
  it('writes non-zero MS-DOS timestamps for an explicit modifiedAt', () => {
    const zip = ZipStore.build([{
      name: SAMPLE_NAME,
      data: Buffer.from(SAMPLE_BODY, 'utf8'),
      modifiedAt: SAMPLE_MODIFIED_AT,
    }]);
    const expected = warsawDosDateTime(SAMPLE_MODIFIED_AT);
    expect(zip.readUInt16LE(ZIP_LOCAL_TIME_OFFSET)).toBe(expected.dosTime);
    expect(zip.readUInt16LE(ZIP_LOCAL_DATE_OFFSET)).toBe(expected.dosDate);
    expect(zip.readUInt16LE(ZIP_LOCAL_TIME_OFFSET)).not.toBe(0);
    expect(zip.readUInt16LE(ZIP_LOCAL_DATE_OFFSET)).not.toBe(0);
  });
});

function warsawDosDateTime(date: Date): { dosTime: number; dosDate: number } {
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: WARSAW_TIME_ZONE,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    })
      .formatToParts(date)
      .map((part) => [part.type, Number(part.value)]),
  );
  const year = parts.year ?? DOS_YEAR_BASE;
  const month = parts.month ?? 1;
  const day = parts.day ?? 1;
  const hour = parts.hour ?? 0;
  const minute = parts.minute ?? 0;
  const second = parts.second ?? 0;
  return {
    dosTime: ((hour & 0x1f) << 11) | ((minute & 0x3f) << 5) | (Math.floor(second / 2) & 0x1f),
    dosDate: (((year - DOS_YEAR_BASE) & 0x7f) << 9) | ((month & 0x0f) << 5) | (day & 0x1f),
  };
}
