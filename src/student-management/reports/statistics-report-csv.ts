import {
  REPORT_CSV_NO_BY_LANG,
  REPORT_CSV_YES_BY_LANG,
  STATISTICS_CSV_HEADERS_BY_LANG,
} from '../../constants/group-report-constants';
import { serializeCsv } from '../csv.util';
import type { GroupReportStatistics } from './group-report-statistics';
import { ReportLang } from './report-format';
import { formatReportTimestamp } from './report-pdf.text';

type CsvLang = 'pl' | 'en';

interface MetricLabel {
  readonly pl: string;
  readonly en: string;
}

const SECTION = {
  group: { pl: 'Grupa', en: 'Group' },
  members: { pl: 'Uczestnicy', en: 'Members' },
  currency: { pl: 'Waluta', en: 'Currency' },
  badges: { pl: 'Odznaki', en: 'Badges' },
  shop: { pl: 'Sklep', en: 'Shop' },
  activities: { pl: 'Aktywności', en: 'Activities' },
  ranks: { pl: 'Rangi', en: 'Ranks' },
  lives: { pl: 'Życia', en: 'Lives' },
} as const satisfies Record<string, MetricLabel>;

const METRIC = {
  generatedAt: { pl: 'Wygenerowano', en: 'Generated at' },
  currencyName: { pl: 'Nazwa waluty', en: 'Currency name' },
  currencyEmoji: { pl: 'Emoji waluty', en: 'Currency emoji' },
  enrolledStudents: { pl: 'Zapisani', en: 'Enrolled students' },
  activeLast7Days: { pl: 'Aktywni (7 dni)', en: 'Active last 7 days' },
  activeLast30Days: { pl: 'Aktywni (30 dni)', en: 'Active last 30 days' },
  postsPublished: { pl: 'Opublikowane wpisy', en: 'Posts published' },
  totalEarned: { pl: 'Łącznie zdobyte', en: 'Total earned' },
  totalCurrentBalance: { pl: 'Bieżące saldo', en: 'Total current balance' },
  totalSpent: { pl: 'Wydane', en: 'Total spent' },
  averageEarned: { pl: 'Średnio zdobyte', en: 'Average earned' },
  averageBalance: { pl: 'Średnie saldo', en: 'Average balance' },
  medianEarned: { pl: 'Mediana zdobytych', en: 'Median earned' },
  maxCurrentBalance: { pl: 'Maks. saldo', en: 'Max current balance' },
  maxTotalEarned: { pl: 'Maks. zdobyte', en: 'Max total earned' },
  totalAvailable: { pl: 'Dostępne odznaki', en: 'Total available' },
  badgesEarned: { pl: 'Przyznane odznaki', en: 'Total earned' },
  uniqueBadgesEarned: { pl: 'Unikalne odznaki', en: 'Unique badges earned' },
  studentsWithBadge: { pl: 'Uczestnicy z odznaką', en: 'Students with badge' },
  averagePerStudent: { pl: 'Średnio na uczestnika', en: 'Average per student' },
  maxEarnedBySingleStudent: { pl: 'Maks. u jednego uczestnika', en: 'Max earned by one student' },
  publishedItems: { pl: 'Opublikowane przedmioty', en: 'Published items' },
  totalPurchased: { pl: 'Kupione', en: 'Total purchased' },
  totalUsed: { pl: 'Użyte', en: 'Total used' },
  currentlyHeld: { pl: 'Aktualnie posiadane', en: 'Currently held' },
  totalCurrencySpent: { pl: 'Wydana waluta', en: 'Total currency spent' },
  totalStages: { pl: 'Etapy', en: 'Total stages' },
  totalActivities: { pl: 'Aktywności', en: 'Total activities' },
  totalCompletions: { pl: 'Zaliczenia', en: 'Total completions' },
  averageCompletionRatePercent: { pl: 'Średni % zaliczeń', en: 'Average completion rate %' },
  maxCompletedBySingleStudent: { pl: 'Maks. zaliczeń u jednego', en: 'Max completed by one student' },
  totalRanks: { pl: 'Liczba rang', en: 'Total ranks' },
  assignedStudents: { pl: 'Uczestnicy z rangą', en: 'Assigned students' },
  livesEnabled: { pl: 'Włączone', en: 'Enabled' },
  livesLabel: { pl: 'Etykieta', en: 'Label' },
  maxLives: { pl: 'Maks. żyć', en: 'Max lives' },
  startingLives: { pl: 'Startowe życia', en: 'Starting lives' },
  averageLives: { pl: 'Średnie życia', en: 'Average lives' },
  studentsWithFullLives: { pl: 'Pełne życia', en: 'Students with full lives' },
  studentsWithZeroLives: { pl: 'Zero żyć', en: 'Students with zero lives' },
  extraLivesPurchased: { pl: 'Kupione extrażycia', en: 'Extra lives purchased' },
} as const satisfies Record<string, MetricLabel>;

function label(pair: MetricLabel, lang: CsvLang): string {
  return pair[lang];
}

function cell(value: string | number | boolean | null, lang: CsvLang): string {
  if (value === null) {
    return '';
  }
  if (typeof value === 'boolean') {
    return value ? REPORT_CSV_YES_BY_LANG[lang] : REPORT_CSV_NO_BY_LANG[lang];
  }
  return String(value);
}

function row(
  lang: CsvLang,
  section: MetricLabel,
  metric: MetricLabel | string,
  value: string | number | boolean | null,
): [string, string, string] {
  const metricText = typeof metric === 'string' ? metric : label(metric, lang);
  return [label(section, lang), metricText, cell(value, lang)];
}

/** Group statistics as `Section;Metric;Value` / `Sekcja;Wskaźnik;Wartość`. */
export function renderStatisticsCsv(statistics: GroupReportStatistics, lang: ReportLang): string {
  const csvLang: CsvLang = lang === ReportLang.En ? 'en' : 'pl';
  const rows: Array<[string, string, string]> = [
    row(csvLang, SECTION.group, METRIC.generatedAt, formatReportTimestamp(statistics.generatedAt, lang)),
    row(csvLang, SECTION.group, METRIC.currencyName, statistics.currencyMeta.name),
    row(csvLang, SECTION.group, METRIC.currencyEmoji, statistics.currencyMeta.emoji),
    row(csvLang, SECTION.members, METRIC.enrolledStudents, statistics.members.enrolledStudents),
    row(csvLang, SECTION.members, METRIC.activeLast7Days, statistics.members.activeLast7Days),
    row(csvLang, SECTION.members, METRIC.activeLast30Days, statistics.members.activeLast30Days),
    row(csvLang, SECTION.members, METRIC.postsPublished, statistics.members.postsPublished),
    row(csvLang, SECTION.currency, METRIC.totalEarned, statistics.currency.totalEarned),
    row(csvLang, SECTION.currency, METRIC.totalCurrentBalance, statistics.currency.totalCurrentBalance),
    row(csvLang, SECTION.currency, METRIC.totalSpent, statistics.currency.totalSpent),
    row(csvLang, SECTION.currency, METRIC.averageEarned, statistics.currency.averageEarned),
    row(csvLang, SECTION.currency, METRIC.averageBalance, statistics.currency.averageBalance),
    row(csvLang, SECTION.currency, METRIC.medianEarned, statistics.currency.medianEarned),
    row(csvLang, SECTION.currency, METRIC.maxCurrentBalance, statistics.currency.maxCurrentBalance),
    row(csvLang, SECTION.currency, METRIC.maxTotalEarned, statistics.currency.maxTotalEarned),
    row(csvLang, SECTION.badges, METRIC.totalAvailable, statistics.badges.totalAvailable),
    row(csvLang, SECTION.badges, METRIC.badgesEarned, statistics.badges.totalEarned),
    row(csvLang, SECTION.badges, METRIC.uniqueBadgesEarned, statistics.badges.uniqueBadgesEarned),
    row(csvLang, SECTION.badges, METRIC.studentsWithBadge, statistics.badges.studentsWithBadge),
    row(csvLang, SECTION.badges, METRIC.averagePerStudent, statistics.badges.averagePerStudent),
    row(csvLang, SECTION.badges, METRIC.maxEarnedBySingleStudent, statistics.badges.maxEarnedBySingleStudent),
    ...statistics.badges.byTier.flatMap((tier) => [
      row(
        csvLang,
        SECTION.badges,
        csvLang === 'pl'
          ? `Poziom ${tier.tierName} — dostępne`
          : `Tier ${tier.tierName} — available`,
        tier.availableCount,
      ),
      row(
        csvLang,
        SECTION.badges,
        csvLang === 'pl'
          ? `Poziom ${tier.tierName} — przyznane`
          : `Tier ${tier.tierName} — earned`,
        tier.earnedCount,
      ),
    ]),
    ...statistics.badges.mostPopular.map((badge) => row(
      csvLang,
      SECTION.badges,
      csvLang === 'pl'
        ? `Najpopularniejsza: ${badge.name ?? 'secret'}`
        : `Most popular: ${badge.name ?? 'secret'}`,
      badge.earnedCount,
    )),
    row(csvLang, SECTION.shop, METRIC.publishedItems, statistics.shop.publishedItems),
    row(csvLang, SECTION.shop, METRIC.totalPurchased, statistics.shop.totalPurchased),
    row(csvLang, SECTION.shop, METRIC.totalUsed, statistics.shop.totalUsed),
    row(csvLang, SECTION.shop, METRIC.currentlyHeld, statistics.shop.currentlyHeldInInventories),
    row(csvLang, SECTION.shop, METRIC.totalCurrencySpent, statistics.shop.totalCurrencySpent),
    ...statistics.shop.mostPopularItems.map((item) => row(
      csvLang,
      SECTION.shop,
      csvLang === 'pl' ? `Najpopularniejszy: ${item.name}` : `Most popular: ${item.name}`,
      item.purchaseCount,
    )),
    row(csvLang, SECTION.activities, METRIC.totalStages, statistics.activities.totalStages),
    row(csvLang, SECTION.activities, METRIC.totalActivities, statistics.activities.totalActivities),
    row(csvLang, SECTION.activities, METRIC.totalCompletions, statistics.activities.totalCompletions),
    row(
      csvLang,
      SECTION.activities,
      METRIC.averageCompletionRatePercent,
      statistics.activities.averageCompletionRatePercent,
    ),
    row(
      csvLang,
      SECTION.activities,
      METRIC.maxCompletedBySingleStudent,
      statistics.activities.maxCompletedBySingleStudent,
    ),
    ...statistics.activities.stageBreakdown.map((stage) => row(
      csvLang,
      SECTION.activities,
      csvLang === 'pl'
        ? `Etap ${stage.name} — % zaliczeń`
        : `Stage ${stage.name} — completion %`,
      stage.completionRatePercent,
    )),
    row(csvLang, SECTION.ranks, METRIC.totalRanks, statistics.ranks.totalRanks),
    row(csvLang, SECTION.ranks, METRIC.assignedStudents, statistics.ranks.assignedStudents),
    ...statistics.ranks.distribution.map((rank) => row(
      csvLang,
      SECTION.ranks,
      csvLang === 'pl' ? `Ranga ${rank.name}` : `Rank ${rank.name}`,
      rank.studentsCount,
    )),
    row(csvLang, SECTION.lives, METRIC.livesEnabled, statistics.lives.enabled),
    row(csvLang, SECTION.lives, METRIC.livesLabel, statistics.lives.label),
    row(csvLang, SECTION.lives, METRIC.maxLives, statistics.lives.maxLives),
    row(csvLang, SECTION.lives, METRIC.startingLives, statistics.lives.startingLives),
    row(csvLang, SECTION.lives, METRIC.averageLives, statistics.lives.averageLives),
    row(csvLang, SECTION.lives, METRIC.studentsWithFullLives, statistics.lives.studentsWithFullLives),
    row(csvLang, SECTION.lives, METRIC.studentsWithZeroLives, statistics.lives.studentsWithZeroLives),
    row(csvLang, SECTION.lives, METRIC.extraLivesPurchased, statistics.lives.extraLivesPurchased),
  ];
  return serializeCsv([...STATISTICS_CSV_HEADERS_BY_LANG[csvLang]], rows);
}
