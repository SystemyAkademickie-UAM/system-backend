import {
  REPORT_PDF_BASE_FONT_SIZE,
  REPORT_PDF_MARGIN_PT,
  REPORT_PDF_MATRIX_COLUMN_LIMIT,
  REPORT_PDF_TABLE_FONT_SIZE,
  REPORT_PDF_TITLE_FONT_SIZE,
} from '../../constants/group-report-constants';
import type {
  GroupGamificationReport,
  GroupReportActivityColumn,
  GroupReportStudent,
  GroupShopReport,
} from '../group-gamification-report.types';
import type { GroupReportStatistics } from './group-report-statistics';
import type {
  CompletionMatrixReport,
  CompletionReportActivity,
  CompletionReportStudent,
  ParticipantReportSummary,
} from './completion-report.types';
import {
  emptyParticipantSummary,
  formatParticipantActivityCounts,
  formatParticipantItemCounts,
} from './participant-report-summary';
import {
  completionPercent,
  filterGamificationStudents,
  type GamificationPdfFilters,
} from './report-pdf.filters';
import { ReportLang } from './report-format';
import {
  REPORT_TYPE_COMPLETIONS,
  REPORT_TYPE_GAMIFICATION,
  REPORT_TYPE_PARTICIPANT,
  REPORT_TYPE_SHOP,
  REPORT_TYPE_STAGE,
  type ReportType,
} from './report-types';
import { formatReportDay, formatReportTimestamp, pdfText } from './report-pdf.text';

const COMPLETED_MARK = 'X';
const MISSING_MARK = '-';
const HEADER_FILL = '#d9e2ef';
const ZEBRA_FILL = '#f4f7fb';
const HAIRLINE = '#c5cdd6';
const COMPLETED_STATUS = 'completed';

type PdfNode = Record<string, unknown> | string;

export interface PdfDocumentInput {
  readonly type: ReportType;
  readonly lang: ReportLang;
  readonly model: object;
  readonly filters?: GamificationPdfFilters;
  readonly shop?: GroupShopReport;
  readonly statistics?: GroupReportStatistics;
}

/** pdfmake document definition for one report. */
export function buildReportDocument(input: PdfDocumentInput): Record<string, unknown> {
  const lang = input.lang;
  const built = buildBody(input);
  const day = formatReportDay(built.generatedAt);
  return {
    pageSize: 'A4',
    pageOrientation: input.type === REPORT_TYPE_PARTICIPANT ? 'portrait' : 'landscape',
    pageMargins: [REPORT_PDF_MARGIN_PT, REPORT_PDF_MARGIN_PT + 16, REPORT_PDF_MARGIN_PT, REPORT_PDF_MARGIN_PT + 8],
    defaultStyle: { font: 'Roboto', fontSize: REPORT_PDF_BASE_FONT_SIZE },
    info: { title: pdfText(built.title) },
    header: () => ({
      margin: [REPORT_PDF_MARGIN_PT, 12, REPORT_PDF_MARGIN_PT, 0],
      text: pdfText(`${built.groupName} · ${built.typeLabel} · ${day}`),
      fontSize: REPORT_PDF_BASE_FONT_SIZE,
    }),
    footer: (currentPage: number, pageCount: number) => ({
      margin: [REPORT_PDF_MARGIN_PT, 0, REPORT_PDF_MARGIN_PT, 10],
      text: pageLabel(lang, currentPage, pageCount),
      alignment: 'right',
      fontSize: REPORT_PDF_BASE_FONT_SIZE,
    }),
    content: built.content,
  };
}

interface BuiltBody {
  readonly title: string;
  readonly groupName: string;
  readonly typeLabel: string;
  readonly generatedAt: string;
  readonly content: PdfNode[];
}

function buildBody(input: PdfDocumentInput): BuiltBody {
  switch (input.type) {
    case REPORT_TYPE_GAMIFICATION:
      return buildGamification(
        input.lang,
        input.model as GroupGamificationReport,
        input.filters,
        input.shop,
        input.statistics,
      );
    case REPORT_TYPE_SHOP:
      return buildShop(input.lang, input.model as GroupShopReport);
    case REPORT_TYPE_PARTICIPANT:
      return buildParticipant(input.lang, input.model as CompletionMatrixReport);
    case REPORT_TYPE_COMPLETIONS:
    case REPORT_TYPE_STAGE:
      return buildMatrixReport(input.lang, input.type, input.model as CompletionMatrixReport);
    default: {
      const unexpected: never = input.type;
      return unexpected;
    }
  }
}

function buildGamification(
  lang: ReportLang,
  report: GroupGamificationReport,
  filters: GamificationPdfFilters | undefined,
  shop: GroupShopReport | undefined,
  statistics: GroupReportStatistics | undefined,
): BuiltBody {
  const applied = filters ?? { rankId: null, stageId: null, onlyIncomplete: false, query: '' };
  const students = filterGamificationStudents(report, applied);
  const activities = applied.stageId === null
    ? report.activities
    : report.activities.filter((activity) => activity.stageId === applied.stageId);
  const view: GroupGamificationReport = { ...report, students, activities };
  const title = lang === ReportLang.En ? `Group report: ${report.group.name}` : `Raport grupy: ${report.group.name}`;
  const content: PdfNode[] = [
    ...titleBlock(lang, title, report.group.name, report.generatedAt, filterLines(lang, report, applied, students.length), false),
    ...headingWithFirst(lang === ReportLang.En ? 'Summary' : 'Podsumowanie', kpiRow(gamificationKpis(lang, view))),
    heading(lang === ReportLang.En ? 'Ranks' : 'Rangi'),
    dataTable(
      lang === ReportLang.En ? ['Rank', 'Required points', 'Participants'] : ['Ranga', 'Wymagane punkty', 'Uczestnicy'],
      rankRows(lang, students),
      ['*', 80, 70],
      [1, 2],
    ),
    heading(lang === ReportLang.En ? 'Participants' : 'Uczestnicy'),
    { text: lang === ReportLang.En ? 'Items: owned / purchased / used' : 'Przedmioty: posiadane / kupione / użyte', fontSize: REPORT_PDF_BASE_FONT_SIZE, margin: [0, 0, 0, 3] },
    participantTable(lang, view),
    heading(lang === ReportLang.En ? 'Activities by stage' : 'Aktywności według etapów'),
    ...stageTables(lang, view),
    heading(lang === ReportLang.En ? 'Completion matrix' : 'Macierz zaliczeń'),
    ...matrixSection(lang, students.map((student) => ({
      name: student.name,
      surname: student.surname,
      nickname: student.nickname,
      percent: `${completionPercent(student.activities.completed, student.activities.total)}%`,
      done: (activityId: number) => student.activities.items.some(
        (item) => item.activityId === activityId && item.status === COMPLETED_STATUS,
      ),
    })), activities.map((activity) => ({
      id: activity.id,
      label: `${activity.stageName} › ${activity.name}`,
      reward: String(activity.reward),
    }))),
  ];
  if (shop !== undefined) {
    content.push(heading(lang === ReportLang.En ? 'Shop' : 'Sklep'), ...shopSections(lang, shop, false));
  }
  if (statistics !== undefined) {
    content.push(...groupStatisticsSection(lang, statistics));
  }
  return {
    title,
    groupName: report.group.name,
    typeLabel: lang === ReportLang.En ? 'group' : 'grupa',
    generatedAt: report.generatedAt,
    content,
  };
}

function buildShop(lang: ReportLang, report: GroupShopReport): BuiltBody {
  const title = lang === ReportLang.En ? `Shop report: ${report.group.name}` : `Raport sklepu: ${report.group.name}`;
  const open = report.group.shopOpen
    ? (lang === ReportLang.En ? 'open' : 'otwarty')
    : (lang === ReportLang.En ? 'closed' : 'zamknięty');
  return {
    title,
    groupName: report.group.name,
    typeLabel: lang === ReportLang.En ? 'shop' : 'sklep',
    generatedAt: report.generatedAt,
    content: [
      ...titleBlock(lang, title, report.group.name, report.generatedAt, [
        lang === ReportLang.En ? `Shop is ${open}` : `Sklep jest ${open}`,
      ], false),
      ...headingWithFirst(lang === ReportLang.En ? 'Totals' : 'Sumy', kpiRow([
        [lang === ReportLang.En ? 'Purchases' : 'Zakupy', String(report.totals.purchases)],
        [lang === ReportLang.En ? 'Uses' : 'Użycia', String(report.totals.uses)],
        [lang === ReportLang.En ? 'Revenue' : 'Przychód', String(report.totals.revenue)],
        [lang === ReportLang.En ? 'Buyers' : 'Kupujący', String(report.totals.distinctBuyers)],
        [lang === ReportLang.En ? 'Listed' : 'Wystawione', String(report.totals.itemsListed)],
        [lang === ReportLang.En ? 'Never bought' : 'Niesprzedane', String(report.totals.itemsNeverBought)],
      ])),
      ...shopSections(lang, report, true),
    ],
  };
}

function buildMatrixReport(lang: ReportLang, type: ReportType, report: CompletionMatrixReport): BuiltBody {
  const stageName = report.scope.stage?.name;
  const title = type === REPORT_TYPE_STAGE
    ? (lang === ReportLang.En ? `Stage report: ${stageName ?? ''}` : `Raport etapu: ${stageName ?? ''}`)
    : (lang === ReportLang.En ? `Completions report: ${report.group.name}` : `Raport zaliczeń: ${report.group.name}`);
  const students = report.students;
  return {
    title,
    groupName: report.group.name,
    typeLabel: type === REPORT_TYPE_STAGE
      ? (lang === ReportLang.En ? 'stage' : 'etap')
      : (lang === ReportLang.En ? 'completions' : 'zaliczenia'),
    generatedAt: report.generatedAt,
    content: [
      ...titleBlock(
        lang,
        title,
        report.group.name,
        report.generatedAt,
        [],
        type === REPORT_TYPE_STAGE,
      ),
      heading(lang === ReportLang.En ? 'Completion by activity' : 'Zaliczenie według aktywności'),
      dataTable(
        lang === ReportLang.En ? ['Activity', 'Completed', '%'] : ['Aktywność', 'Zaliczone', '%'],
        report.activities.map((activity) => {
          const done = students.filter((student) => isCompletionDone(student, activity.id)).length;
          return [
            `${activity.stageName} › ${activity.name}`,
            `${done}/${students.length}`,
            `${completionPercent(done, students.length)}%`,
          ];
        }),
        ['*', 70, 40],
        [2],
      ),
      heading(lang === ReportLang.En ? 'Completion matrix' : 'Macierz zaliczeń'),
      ...matrixSection(lang, students.map((student) => ({
        name: student.name,
        surname: student.surname,
        nickname: student.nickname,
        percent: `${completionPercent(student.completed, student.total)}%`,
        done: (activityId: number) => isCompletionDone(student, activityId),
      })), report.activities.map((activity) => ({
        id: activity.id,
        label: `${activity.stageName} › ${activity.name}`,
        reward: '',
      }))),
    ],
  };
}

function buildParticipant(lang: ReportLang, report: CompletionMatrixReport): BuiltBody {
  const person = report.scope.participant;
  const student = report.students[0];
  const name = person === undefined
    ? ''
    : `${person.surname} ${person.name}`.trim();
  const title = lang === ReportLang.En ? `Participant report: ${name}` : `Raport uczestnika: ${name}`;
  const summary = report.summary ?? emptyParticipantSummary(student?.completed ?? 0, student?.total ?? 0);
  const stages = groupCompletionStages(report.activities);
  const identity = participantIdentityLine(lang, person);
  const content: PdfNode[] = [
    ...titleBlock(lang, title, report.group.name, report.generatedAt, identity.length > 0 ? [identity] : [], true),
    heading(lang === ReportLang.En ? 'Summary' : 'Podsumowanie'),
    ...participantSummaryRows(lang, summary),
  ];
  if (stages.length === 0) {
    content.push({ text: lang === ReportLang.En ? 'No activities.' : 'Brak aktywności.', margin: [0, 4, 0, 0] });
  }
  for (const stage of stages) {
    content.push(heading(stage.name));
    content.push(dataTable(
      lang === ReportLang.En ? ['Activity', 'Status'] : ['Aktywność', 'Status'],
      stage.activities.map((activity) => [
        activity.name,
        statusLabel(lang, student !== undefined && isCompletionDone(student, activity.id)),
      ]),
      ['*', 80],
      [],
    ));
  }
  return {
    title,
    groupName: report.group.name,
    typeLabel: lang === ReportLang.En ? 'participant' : 'uczestnik',
    generatedAt: report.generatedAt,
    content,
  };
}

function participantSummaryRows(lang: ReportLang, summary: ParticipantReportSummary): PdfNode[] {
  const none = lang === ReportLang.En ? 'none' : 'brak';
  const badges = summary.badges.length === 0
    ? none
    : summary.badges.map((badge) => {
      const secret = badge.isSecret ? (lang === ReportLang.En ? ' (secret)' : ' (tajna)') : '';
      return `${badge.name}${secret}`;
    }).join(', ');
  return [
    kpiRow([
      [lang === ReportLang.En ? 'Rank' : 'Ranga', summary.rank?.name ?? none],
      [lang === ReportLang.En ? 'Balance' : 'Saldo', String(summary.balance)],
      [lang === ReportLang.En ? 'Earned' : 'Zdobyte', String(summary.earned)],
    ]),
    kpiRow([
      [lang === ReportLang.En ? 'Activities' : 'Aktywności', formatParticipantActivityCounts(summary)],
      [lang === ReportLang.En ? 'Badges' : 'Odznaki', badges],
      [
        lang === ReportLang.En ? 'Items (owned/purchased/used)' : 'Przedmioty (posiadane/kupione/użyte)',
        formatParticipantItemCounts(summary),
      ],
    ]),
  ];
}

function shopSections(lang: ReportLang, report: GroupShopReport, includePurchases: boolean): PdfNode[] {
  const nodes: PdfNode[] = [
    heading(lang === ReportLang.En ? 'Items' : 'Przedmioty'),
    dataTable(
      lang === ReportLang.En
        ? ['Item', 'Price', 'Stock', 'Purchased', 'Used', 'Owned', 'Buyers', 'Last purchase', 'Notes']
        : ['Przedmiot', 'Cena', 'Stan', 'Kupione', 'Użyte', 'Posiadane', 'Kupujący', 'Ostatni zakup', 'Uwagi'],
      report.items.map((item) => [
        item.name,
        item.basePrice === null ? '' : String(item.basePrice),
        item.stockQuantity === null ? '' : String(item.stockQuantity),
        String(item.purchasedCount),
        String(item.usedCount),
        String(item.ownedNow),
        String(item.buyers),
        item.lastPurchaseAt === null ? '' : formatReportTimestamp(item.lastPurchaseAt, lang),
        shopNotes(lang, item.listed, item.isExtraLife),
      ]),
      ['*', 40, 36, 48, 36, 52, 48, 70, 70],
      [1, 2, 3, 4, 5, 6],
    ),
  ];
  if (includePurchases && report.purchases !== undefined) {
    nodes.push(heading(lang === ReportLang.En ? 'Purchase log' : 'Dziennik zakupów'));
    nodes.push(dataTable(
      lang === ReportLang.En
        ? ['At', 'First name', 'Last name', 'Nickname', 'Item', 'Price']
        : ['Kiedy', 'Imię', 'Nazwisko', 'Pseudonim', 'Przedmiot', 'Cena'],
      report.purchases.map((entry) => [
        formatReportTimestamp(entry.at, lang),
        entry.studentName ?? '',
        entry.studentSurname ?? entry.student,
        entry.studentNickname ?? '',
        entry.itemName,
        String(entry.price),
      ]),
      ['*', '*', '*', '*', '*', 50],
      [5],
    ));
  }
  return nodes;
}

function gamificationKpis(lang: ReportLang, report: GroupGamificationReport): Array<[string, string]> {
  const students = report.students;
  const count = students.length;
  const average = (total: number) => (count === 0 ? 0 : total / count);
  const percents = students.map((student) => completionPercent(student.activities.completed, student.activities.total));
  const percentSum = percents.reduce((total, value) => total + value, 0);
  const earned = students.reduce((total, student) => total + student.totalEarned, 0);
  const currency = pdfText(report.group.currency);
  const earnedLabel = currency.length > 0
    ? (lang === ReportLang.En ? `Earned (${currency})` : `Zdobyte (${currency})`)
    : (lang === ReportLang.En ? 'Earned' : 'Zdobyte');
  const rows: Array<[string, string]> = [
    [lang === ReportLang.En ? 'Participants' : 'Uczestnicy', String(count)],
    [lang === ReportLang.En ? 'Average completion' : 'Średnie zaliczenie', `${Math.round(average(percentSum))}%`],
    [earnedLabel, String(earned)],
    [lang === ReportLang.En ? 'Average earned' : 'Średnio zdobyte', String(Math.round(average(earned)))],
  ];
  if (report.group.livesEnabled) {
    const lives = students.reduce((total, student) => total + student.lives, 0);
    const lost = students.reduce((total, student) => total + student.livesLost, 0);
    const livesName = pdfText(report.group.livesLabel);
    const livesLabel = livesName.length > 0 ? livesName : (lang === ReportLang.En ? 'Lives' : 'Życia');
    rows.push(
      [lang === ReportLang.En ? `Average ${livesLabel}` : `Średnio ${livesLabel}`, String(Math.round(average(lives) * 10) / 10)],
      [lang === ReportLang.En ? `${livesLabel} lost` : `Utracone ${livesLabel}`, String(lost)],
    );
  }
  rows.push(
    [lang === ReportLang.En ? 'Badges' : 'Odznaki', String(students.reduce((total, student) => total + student.badges.length, 0))],
    [lang === ReportLang.En ? 'Items purchased' : 'Kupione przedmioty', String(students.reduce((total, student) => total + student.items.purchasedCount, 0))],
    [lang === ReportLang.En ? 'Items used' : 'Użyte przedmioty', String(students.reduce((total, student) => total + student.items.usedCount, 0))],
  );
  return rows;
}

function participantTable(lang: ReportLang, report: GroupGamificationReport): PdfNode {
  const lives = report.group.livesEnabled;
  const headers = [
    '#',
    lang === ReportLang.En ? 'First name' : 'Imię',
    lang === ReportLang.En ? 'Last name' : 'Nazwisko',
    lang === ReportLang.En ? 'Nickname' : 'Pseudonim',
    lang === ReportLang.En ? 'Rank' : 'Ranga',
    lang === ReportLang.En ? 'Balance' : 'Saldo',
    lang === ReportLang.En ? 'Earned' : 'Zdobyte',
  ];
  if (lives) {
    headers.push(lang === ReportLang.En ? 'Lives' : 'Życia');
  }
  headers.push(
    lang === ReportLang.En ? 'Activities' : 'Aktywności',
    lang === ReportLang.En ? 'Badges' : 'Odznaki',
    lang === ReportLang.En ? 'Items (owned/purch./used)' : 'Przedmioty (pos./kup./uż.)',
  );
  const rows = report.students.map((student, index) => {
    const percent = completionPercent(student.activities.completed, student.activities.total);
    const badges = student.badges.map((badge) => {
      const secret = badge.isSecret ? (lang === ReportLang.En ? ' (secret)' : ' (tajna)') : '';
      return `${badge.name}${secret}`;
    }).join(', ');
    const owned = student.items.owned.reduce((total, item) => total + item.quantity, 0);
    const cells = [
      String(index + 1),
      student.name,
      student.surname,
      student.nickname,
      student.rank?.name ?? (lang === ReportLang.En ? 'none' : 'brak'),
      String(student.currency),
      String(student.totalEarned),
    ];
    if (lives) {
      cells.push(`${student.lives} / ${student.livesLost}`);
    }
    cells.push(
      `${student.activities.completed}/${student.activities.total} (${percent}%)`,
      `${student.badges.length}${badges.length > 0 ? `: ${badges}` : ''}`,
      `${owned} / ${student.items.purchasedCount} / ${student.items.usedCount}`,
    );
    return cells;
  });
  const widths = lives
    ? [18, '*', '*', '*', 50, 36, 36, 36, 60, '*', 70]
    : [18, '*', '*', '*', 50, 36, 36, 60, '*', 70];
  const numeric = lives ? [0, 5, 6, 7] : [0, 5, 6];
  return dataTable(headers, rows, widths, numeric);
}

function stageTables(lang: ReportLang, report: GroupGamificationReport): PdfNode[] {
  const stages = groupActivityStages(report.activities);
  if (stages.length === 0) {
    return [{ text: lang === ReportLang.En ? 'No activities.' : 'Brak aktywności.', margin: [0, 2, 0, 6] }];
  }
  const nodes: PdfNode[] = [];
  for (const stage of stages) {
    nodes.push({ text: pdfText(stage.name), bold: true, margin: [0, 4, 0, 2] });
    nodes.push(dataTable(
      lang === ReportLang.En
        ? ['Activity', 'Reward', 'Visible', 'Completed', '%']
        : ['Aktywność', 'Nagroda', 'Widoczna', 'Zaliczone', '%'],
      stage.activities.map((activity) => {
        const done = report.students.filter((student) => student.activities.items.some(
          (item) => item.activityId === activity.id && item.status === COMPLETED_STATUS,
        )).length;
        const visible = activity.isVisible
          ? (lang === ReportLang.En ? 'yes' : 'tak')
          : (lang === ReportLang.En ? 'hidden' : 'ukryta');
        return [
          activity.name,
          String(activity.reward),
          visible,
          `${done}/${report.students.length}`,
          `${completionPercent(done, report.students.length)}%`,
        ];
      }),
      ['*', 50, 50, 70, 40],
      [1, 4],
    ));
  }
  return nodes;
}

interface MatrixPerson {
  readonly name: string;
  readonly surname: string;
  readonly nickname: string;
  readonly percent: string;
  readonly done: (activityId: number) => boolean;
}

interface MatrixActivity {
  readonly id: number;
  readonly label: string;
  readonly reward: string;
}

function matrixSection(lang: ReportLang, people: readonly MatrixPerson[], activities: readonly MatrixActivity[]): PdfNode[] {
  if (activities.length === 0) {
    return [{ text: lang === ReportLang.En ? 'No activities.' : 'Brak aktywności.', margin: [0, 2, 0, 6] }];
  }
  const nodes: PdfNode[] = [];
  for (let start = 0; start < activities.length; start += REPORT_PDF_MATRIX_COLUMN_LIMIT) {
    const slice = activities.slice(start, start + REPORT_PDF_MATRIX_COLUMN_LIMIT);
    nodes.push({
      text: lang === ReportLang.En ? 'Column legend' : 'Legenda kolumn',
      bold: true,
      margin: [0, 4, 0, 2],
    });
    nodes.push(dataTable(
      lang === ReportLang.En ? ['No.', 'Activity', 'Reward'] : ['Nr', 'Aktywność', 'Nagroda'],
      slice.map((activity, index) => [`A${start + index + 1}`, activity.label, activity.reward]),
      [36, '*', 50],
      [],
    ));
    const headers = [
      lang === ReportLang.En ? 'First name' : 'Imię',
      lang === ReportLang.En ? 'Last name' : 'Nazwisko',
      lang === ReportLang.En ? 'Nickname' : 'Pseudonim',
      '%',
      ...slice.map((_, index) => `A${start + index + 1}`),
    ];
    const rows = people.map((person) => [
      person.name,
      person.surname,
      person.nickname,
      person.percent,
      ...slice.map((activity) => (person.done(activity.id) ? COMPLETED_MARK : MISSING_MARK)),
    ]);
    nodes.push(dataTable(headers, rows, ['*', '*', '*', 36, ...slice.map(() => '*')], [3]));
  }
  return nodes;
}

function filterLines(
  lang: ReportLang,
  report: GroupGamificationReport,
  filters: GamificationPdfFilters,
  matched: number,
): string[] {
  const total = report.students.length;
  const active = filters.rankId !== null || filters.stageId !== null || filters.onlyIncomplete || filters.query.length > 0;
  const showing = lang === ReportLang.En
    ? `Showing ${matched} of ${total} participants`
    : `Pokazano ${matched} z ${total} uczestników`;
  if (!active) {
    return [];
  }
  const parts: string[] = [];
  if (filters.rankId === 'none') {
    parts.push(lang === ReportLang.En ? 'rank: none' : 'ranga: brak');
  } else if (filters.rankId !== null) {
    const rank = report.students.find((student) => String(student.rank?.id) === filters.rankId)?.rank;
    parts.push(lang === ReportLang.En ? `rank: ${rank?.name ?? filters.rankId}` : `ranga: ${rank?.name ?? filters.rankId}`);
  }
  if (filters.stageId !== null) {
    const stage = report.activities.find((activity) => activity.stageId === filters.stageId);
    parts.push(lang === ReportLang.En ? `stage: ${stage?.stageName ?? filters.stageId}` : `etap: ${stage?.stageName ?? filters.stageId}`);
  }
  if (filters.onlyIncomplete) {
    parts.push(lang === ReportLang.En ? 'only incomplete' : 'tylko nieukończone');
  }
  if (filters.query.length > 0) {
    parts.push(lang === ReportLang.En ? `search: ${filters.query}` : `szukaj: ${filters.query}`);
  }
  const prefix = lang === ReportLang.En ? 'Filters' : 'Filtry';
  return [`${prefix}: ${parts.join(', ')}`, showing];
}

function titleBlock(
  lang: ReportLang,
  title: string,
  groupName: string,
  generatedAt: string,
  lines: readonly string[],
  showGroupName: boolean,
): PdfNode[] {
  const generatedLabel = lang === ReportLang.En ? 'Generated' : 'Wygenerowano';
  const nodes: PdfNode[] = [
    { text: pdfText(title), fontSize: REPORT_PDF_TITLE_FONT_SIZE, bold: true, margin: [0, 0, 0, 2] },
  ];
  if (showGroupName) {
    nodes.push({ text: pdfText(groupName), fontSize: 11, margin: [0, 0, 0, 2] });
  }
  nodes.push({
    text: `${generatedLabel}: ${formatReportTimestamp(generatedAt, lang)}`,
    fontSize: REPORT_PDF_BASE_FONT_SIZE,
    margin: [0, 0, 0, 2],
  });
  nodes.push(...lines.map((line) => ({ text: pdfText(line), fontSize: REPORT_PDF_BASE_FONT_SIZE, margin: [0, 0, 0, 1] })));
  return nodes;
}

function groupStatisticsSection(lang: ReportLang, statistics: GroupReportStatistics): PdfNode[] {
  const en = lang === ReportLang.En;
  const membersRow = kpiRow([
    [en ? 'Enrolled' : 'Zapisani', String(statistics.members.enrolledStudents)],
    [en ? 'Active 7d' : 'Aktywni 7 dni', String(statistics.members.activeLast7Days)],
    [en ? 'Active 30d' : 'Aktywni 30 dni', String(statistics.members.activeLast30Days)],
    [en ? 'Posts' : 'Wpisy', String(statistics.members.postsPublished)],
  ]);
  const currencyRow = kpiRow([
    [en ? 'Earned' : 'Zdobyte', String(statistics.currency.totalEarned)],
    [en ? 'Balance' : 'Saldo', String(statistics.currency.totalCurrentBalance)],
    [en ? 'Spent' : 'Wydane', String(statistics.currency.totalSpent)],
    [en ? 'Median earned' : 'Mediana zdobytych', String(statistics.currency.medianEarned)],
  ]);
  const activityRow = kpiRow([
    [en ? 'Badges earned' : 'Odznaki', String(statistics.badges.totalEarned)],
    [en ? 'Shop purchases' : 'Zakupy', String(statistics.shop.totalPurchased)],
    [en ? 'Completions' : 'Zaliczenia', String(statistics.activities.totalCompletions)],
    [en ? 'Avg completion %' : 'Średni % zaliczeń', `${statistics.activities.averageCompletionRatePercent}%`],
  ]);
  const nodes: PdfNode[] = [
    {
      unbreakable: true,
      stack: [
        heading(en ? 'Group statistics' : 'Statystyki grupy'),
        membersRow,
        currencyRow,
        activityRow,
      ],
    },
  ];
  if (statistics.badges.byTier.length > 0) {
    nodes.push({
      unbreakable: true,
      stack: [
        {
          text: en ? 'Badges' : 'Odznaki',
          bold: true,
          margin: [0, 4, 0, 2],
        },
        dataTable(
          en
            ? ['Tier', 'Available', 'Earned']
            : ['Poziom', 'Dostępne', 'Przyznane'],
          statistics.badges.byTier.map((tier) => [
            tier.tierName,
            String(tier.availableCount),
            String(tier.earnedCount),
          ]),
          ['*', 70, 70],
          [1, 2],
        ),
      ],
    });
  }
  if (statistics.badges.mostPopular.length > 0) {
    nodes.push(dataTable(
      en ? ['Popular badge', 'Earned', 'Share %'] : ['Popularna odznaka', 'Przyznane', 'Udział %'],
      statistics.badges.mostPopular.map((badge) => [
        badge.name ?? (en ? 'secret' : 'sekretna'),
        String(badge.earnedCount),
        String(badge.sharePercent),
      ]),
      ['*', 70, 70],
      [1, 2],
    ));
  }
  if (statistics.shop.mostPopularItems.length > 0) {
    nodes.push(dataTable(
      en ? ['Popular item', 'Purchases'] : ['Popularny przedmiot', 'Zakupy'],
      statistics.shop.mostPopularItems.map((item) => [item.name, String(item.purchaseCount)]),
      ['*', 80],
      [1],
    ));
  }
  if (statistics.activities.stageBreakdown.length > 0) {
    nodes.push(dataTable(
      en
        ? ['Stage', 'Activities', 'Completions', '%']
        : ['Etap', 'Aktywności', 'Zaliczenia', '%'],
      statistics.activities.stageBreakdown.map((stage) => [
        stage.name,
        String(stage.activitiesCount),
        String(stage.completionsCount),
        String(stage.completionRatePercent),
      ]),
      ['*', 70, 80, 40],
      [1, 2, 3],
    ));
  }
  if (statistics.ranks.distribution.length > 0) {
    nodes.push(dataTable(
      en ? ['Rank', 'Students', 'Share %'] : ['Ranga', 'Uczestnicy', 'Udział %'],
      statistics.ranks.distribution.map((rank) => [
        rank.name,
        String(rank.studentsCount),
        String(rank.sharePercent),
      ]),
      ['*', 70, 70],
      [1, 2],
    ));
  }
  nodes.push(kpiRow([
    [en ? 'Lives on' : 'Życia włączone', statistics.lives.enabled ? (en ? 'yes' : 'tak') : (en ? 'no' : 'nie')],
    [en ? 'Average lives' : 'Średnie życia', String(statistics.lives.averageLives)],
    [en ? 'Zero lives' : 'Zero żyć', String(statistics.lives.studentsWithZeroLives)],
    [en ? 'Extra lives bought' : 'Kupione extrażycia', String(statistics.lives.extraLivesPurchased)],
  ]));
  return nodes;
}

function heading(text: string): PdfNode {
  return { text: pdfText(text), fontSize: 12, bold: true, margin: [0, 8, 0, 3] };
}

function headingWithFirst(text: string, first: PdfNode): PdfNode[] {
  return [{
    unbreakable: true,
    stack: [heading(text), first],
  }];
}

function kpiRow(items: ReadonlyArray<readonly [string, string]>): PdfNode {
  return {
    unbreakable: true,
    stack: [
      {
        columns: items.map(([label, value]) => ({
          width: '*',
          stack: [
            { text: pdfText(label), fontSize: 7, color: '#445066' },
            { text: pdfText(value), bold: true, fontSize: 11 },
          ],
        })),
        columnGap: 8,
        margin: [0, 0, 0, 6],
      },
    ],
  };
}

function participantIdentityLine(
  lang: ReportLang,
  person: CompletionMatrixReport['scope']['participant'],
): string {
  if (person === undefined) {
    return '';
  }
  const first = lang === ReportLang.En ? 'First name' : 'Imię';
  const last = lang === ReportLang.En ? 'Last name' : 'Nazwisko';
  const nick = lang === ReportLang.En ? 'Nickname' : 'Pseudonim';
  const parts = [
    `${first}: ${person.name}`,
    `${last}: ${person.surname}`,
  ];
  if (person.nickname.length > 0) {
    parts.push(`${nick}: ${person.nickname}`);
  }
  return parts.join(' · ');
}

function dataTable(
  headers: readonly string[],
  rows: readonly (readonly string[])[],
  widths: ReadonlyArray<number | string>,
  numericColumns: readonly number[],
): PdfNode {
  const headerRow = headers.map((header) => ({
    text: pdfText(header),
    bold: true,
    fontSize: REPORT_PDF_TABLE_FONT_SIZE,
  }));
  const body = [
    headerRow,
    ...rows.map((row) => row.map((cell, index) => ({
      text: pdfText(cell),
      fontSize: REPORT_PDF_TABLE_FONT_SIZE,
      alignment: numericColumns.includes(index) ? 'right' : 'left',
    }))),
  ];
  return {
    table: { headerRows: 1, dontBreakRows: true, widths: [...widths], body },
    layout: {
      hLineWidth: () => 0.4,
      vLineWidth: () => 0.4,
      hLineColor: () => HAIRLINE,
      vLineColor: () => HAIRLINE,
      fillColor: (rowIndex: number) => {
        if (rowIndex === 0) {
          return HEADER_FILL;
        }
        return rowIndex % 2 === 0 ? ZEBRA_FILL : null;
      },
      paddingLeft: () => 3,
      paddingRight: () => 3,
      paddingTop: () => 2,
      paddingBottom: () => 2,
    },
    margin: [0, 0, 0, 6],
  };
}

function rankRows(lang: ReportLang, students: readonly GroupReportStudent[]): string[][] {
  const buckets = new Map<string, { name: string; points: string; count: number }>();
  for (const student of students) {
    const key = student.rank === null ? 'none' : String(student.rank.id);
    const current = buckets.get(key);
    if (current !== undefined) {
      current.count += 1;
      continue;
    }
    buckets.set(key, {
      name: student.rank?.name ?? (lang === ReportLang.En ? 'none' : 'brak'),
      points: student.rank === null ? '' : String(student.rank.requiredPoints),
      count: 1,
    });
  }
  if (buckets.size === 0) {
    return [[lang === ReportLang.En ? 'none' : 'brak', '', '0']];
  }
  return [...buckets.values()].map((bucket) => [bucket.name, bucket.points, String(bucket.count)]);
}

function shopNotes(lang: ReportLang, listed: boolean, extraLife: boolean): string {
  const notes: string[] = [];
  if (!listed) {
    notes.push(lang === ReportLang.En ? 'unlisted' : 'niewystawiony');
  }
  if (extraLife) {
    notes.push(lang === ReportLang.En ? 'extra life' : 'dodatkowe życie');
  }
  return notes.join(', ');
}

function pageLabel(lang: ReportLang, currentPage: number, pageCount: number): string {
  return lang === ReportLang.En
    ? `Page ${currentPage} of ${pageCount}`
    : `Strona ${currentPage} / ${pageCount}`;
}

function statusLabel(lang: ReportLang, done: boolean): string {
  if (done) {
    return lang === ReportLang.En ? 'completed' : 'zaliczone';
  }
  return lang === ReportLang.En ? 'not completed' : 'niezaliczone';
}

function isCompletionDone(student: CompletionReportStudent, activityId: number): boolean {
  return student.activities.some((activity) => activity.activityId === activityId && activity.status === COMPLETED_STATUS);
}

function groupActivityStages(
  activities: readonly GroupReportActivityColumn[],
): Array<{ name: string; activities: GroupReportActivityColumn[] }> {
  const stages: Array<{ name: string; activities: GroupReportActivityColumn[] }> = [];
  for (const activity of activities) {
    const last = stages[stages.length - 1];
    if (last !== undefined && last.activities[0]?.stageId === activity.stageId) {
      last.activities.push(activity);
      continue;
    }
    stages.push({ name: activity.stageName, activities: [activity] });
  }
  return stages;
}

function groupCompletionStages(
  activities: readonly CompletionReportActivity[],
): Array<{ name: string; activities: CompletionReportActivity[] }> {
  const stages: Array<{ name: string; activities: CompletionReportActivity[] }> = [];
  for (const activity of activities) {
    const last = stages[stages.length - 1];
    if (last !== undefined && last.activities[0]?.stageId === activity.stageId) {
      last.activities.push(activity);
      continue;
    }
    stages.push({ name: activity.stageName, activities: [activity] });
  }
  return stages;
}
