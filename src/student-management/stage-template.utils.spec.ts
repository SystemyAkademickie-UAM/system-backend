import {
  buildStageTemplateCsv,
  buildUniqueStudentHeaders,
  formatStudentColumnHeader,
  parseSemicolonCsv,
  resolveStudentFromHeader,
  STAGE_TEMPLATE_FIRST_HEADER,
  UTF8_BOM,
} from './stage-template.utils';

describe('stage-template.utils', () => {
  const students = [
    { accountId: 10, name: 'Jan', surname: 'Kowalski', nickname: 'janko' },
    { accountId: 20, name: 'Anna', surname: 'Nowak', nickname: 'anka' },
  ];

  it('builds semicolon CSV with BOM, expected first header, student format, and pre-filled 1s', () => {
    const csv = buildStageTemplateCsv({
      students,
      activities: [
        { id: 1, name: 'Zadanie 1' },
        { id: 2, name: 'Zadanie; specjalne' },
      ],
      completedByActivityId: new Map([[1, new Set([20])]]),
    });

    expect(csv.startsWith(UTF8_BOM)).toBe(true);
    const parsed = parseSemicolonCsv(csv);
    expect(parsed).toEqual([
      [STAGE_TEMPLATE_FIRST_HEADER, 'Jan Kowalski (janko)', 'Anna Nowak (anka)'],
      ['Zadanie 1', '', '1'],
      ['Zadanie; specjalne', '', ''],
    ]);
  });

  it('disambiguates identical student labels with #accountId', () => {
    const duplicates = [
      { accountId: 1, name: 'Jan', surname: 'Kowalski', nickname: 'jan' },
      { accountId: 2, name: 'Jan', surname: 'Kowalski', nickname: 'jan' },
    ];
    const headers = buildUniqueStudentHeaders(duplicates);
    expect(headers.get(1)).toBe('Jan Kowalski (jan) #1');
    expect(headers.get(2)).toBe('Jan Kowalski (jan) #2');
    expect(resolveStudentFromHeader('Jan Kowalski (jan) #2', duplicates, headers)?.accountId).toBe(2);
  });

  it('resolves students flexibly by exact header or nickname', () => {
    const headers = buildUniqueStudentHeaders(students);
    expect(formatStudentColumnHeader(students[0])).toBe('Jan Kowalski (janko)');
    expect(resolveStudentFromHeader('jan kowalski (janko)', students, headers)?.accountId).toBe(10);
    expect(resolveStudentFromHeader('anka', students, headers)?.accountId).toBe(20);
    expect(resolveStudentFromHeader('Nieznany (xyz)', students, headers)).toBeNull();
  });

  it('parses Notepad CRLF edits with quotes and ignores trailing blank lines', () => {
    const text = '\uFEFFnazwy aktywności;Jan Kowalski (janko);Anna Nowak (anka)\r\n"Lab 1; intro";1; \r\n\r\nLab 2;0;1\r\n';
    const rows = parseSemicolonCsv(text);
    expect(rows).toEqual([
      ['nazwy aktywności', 'Jan Kowalski (janko)', 'Anna Nowak (anka)'],
      ['Lab 1; intro', '1', ' '],
      ['Lab 2', '0', '1'],
    ]);
  });
});
