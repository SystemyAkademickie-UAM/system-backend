# Reports

Shared rules for the five group reports. Endpoint table, auth, and JSON examples are in [api.md](./api.md).

The frontend download name (`src/utils/reportFilename.js` on `feature/reports-rework`) must use the same slug table, the same Warsaw date vectors, and the same type words as `buildReportFilename`. If a vector changes, update both tests.

## Group report completeness

The gamification report is the complete group report. Completions and every stage sit in `activities` plus `students[].activities.items`. Participant summaries are the per-student rank, balance, earned, activity counts (`percent` = completed/total), badges, and item counts already on `GroupReportStudent`.

Download JSON (`download=1`), XML, PDF, and the CSV ZIP also include:

- `shop` — the shop report with the purchase log (JSON/XML). PDF and the ZIP shop CSV keep the item table only.
- `statistics` — the same payload as `GET /groups/:groupId/statistics`, without `cacheTtlSeconds` (that field is a live cache TTL, not a file property). Inline JSON without `download=1` does **not** gain these keys.

## CSV ZIP

`GET /groups/:groupId/reports/gamification?format=csv` returns `application/zip` named `raport-grupa-<slug>-<YYYY-MM-DD>.zip` / `report-group-<slug>-<YYYY-MM-DD>.zip`. Four UTF-8 BOM `;` CRLF files, headers in `lang`:

| PL | EN |
| --- | --- |
| `uczestnicy.csv` | `participants.csv` |
| `zaliczenia.csv` | `completions.csv` |
| `sklep.csv` | `shop.csv` |
| `statystyki.csv` | `statistics.csv` |

`uczestnicy.csv` / `participants.csv` is one row per student. It starts with `Imię;Nazwisko;Pseudonim` / `First name;Last name;Nickname`, keeps the per-activity and per-product columns, and adds `Zaliczone;Razem;Procent` plus item totals. The `Życia` / `Lives` column is present only when lives are enabled. Missing rank and badges are `brak` / `none`. Completions, stage, and participant CSVs use the same three identity columns and follow `lang`. Shop item CSV drops internal ids and revenue, uses spaced headers, `Tak`/`Nie` / `Yes`/`No`, and a Warsaw timestamp. The purchase-log CSV (`detail=1`) is `Kiedy;Imię;Nazwisko;Pseudonim;Przedmiot;Cena` / `At;First name;Last name;Nickname;Item;Price`.

`statystyki.csv` / `statistics.csv` is `Sekcja;Wskaźnik;Wartość` / `Section;Metric;Value`. It has no group-id row. `Wygenerowano` / `Generated at` uses `DD.MM.YYYY, HH:MM (UTC+1)` in winter and `(UTC+2)` in summer. Booleans are `Tak`/`Nie` / `Yes`/`No`.

## File names

`<raport|report>-<type>-<group-slug>-<YYYY-MM-DD>.<ext>`

| | Polish | English |
| --- | --- | --- |
| Word | `raport` | `report` |
| Gamification | `grupa` | `group` |
| Shop | `sklep` | `shop` |
| Completions | `zaliczenia` | `completions` |
| Stage | `etap-<stage slug>` | `stage-<stage slug>` |
| Participant | `uczestnik-<slug>` | `participant-<slug>` |

The participant slug is the nickname when that slug is non-empty, otherwise the surname. An empty group slug becomes `group-<publicGroupId>` (the word `group` stays English). An empty stage slug becomes `etap-<id>` or `stage-<id>`. An empty nickname and surname become `uczestnik-<accountId>` or `participant-<accountId>`.

The date is `generatedAt` in `Europe/Warsaw` (`REPORT_TIME_ZONE`). Examples locked by tests:

- `raport-grupa-efef-2026-12-14.pdf`
- `report-shop-efef-2026-12-14.xml`
- `raport-etap-wprowadzenie-efef-2026-12-14.csv`
- `raport-uczestnik-lekawska-efef-2026-12-14.csv` (nickname slug empty, surname Łękawska)
- `raport-grupa-group-100007-2026-12-14.csv` (group name slugs to empty)

| `generatedAt` | Warsaw date |
| --- | --- |
| `2026-12-13T23:30:00Z` | `2026-12-14` (CET, UTC+1) |
| `2026-12-13T22:30:00Z` | `2026-12-13` |
| `2026-07-14T22:30:00Z` | `2026-07-15` (CEST, UTC+2) |
| `2026-07-14T21:30:00Z` | `2026-07-14` |

### Slug

NFKD, drop combining marks, map `ł/Ł→l`, `ø/Ø→o`, `đ/Đ→d`, `ß→ss`, `æ/Æ→ae`, `œ/Œ→oe`, lower-case, runs of non-`[a-z0-9]` become one `-`, trim `-`, max 40 characters (cut on a hyphen when one sits inside the window). The finished name never contains `/ \ : * ? " < > |`, controls, or a leading dot, and is at most 120 characters.

| Input | Slug |
| --- | --- |
| `Łódź` | `lodz` |
| `Żaneta Łękawska-Śródka` | `zaneta-lekawska-srodka` |
| `Zażółć gęślą jaźń` | `zazolc-gesla-jazn` |
| `Łódź — Grupa 3/B` | `lodz-grupa-3-b` |
| `æœøđß` | `aeoeodss` |
| `Hello 😀 world` | `hello-world` |
| `!!!` | empty |
| `../etc` | `etc` |
| `say "hi"` | `say-hi` |
| `hello...` | `hello` |

`Content-Disposition` is `attachment; filename="<ascii fallback>"; filename*=UTF-8''<RFC 8187>`. The ASCII fallback replaces non-ASCII with `_` and escapes `"` and `\`. `filename*` also percent-encodes `' ( ) *` and space. CORS `exposedHeaders` includes `Content-Disposition`.

## XML

Own serializer, no XML library. Prolog `<?xml version="1.0" encoding="UTF-8"?>`, no BOM, no namespaces, 2-space indent, trailing newline. Root:

```xml
<report type="gamification" schemaVersion="1" generatedAt="2026-12-14T10:00:00.000Z">
```

`schemaVersion` is a root attribute on every report. Gamification and shop JSON do not gain that key. Completions, stage, and participant JSON already have `schemaVersion`, so it is also a child element.

| JSON | XML |
| --- | --- |
| object | element, keys as children |
| array | wrapper named like the key, one child per item |
| `null` | `<name nil="true"/>` |
| boolean | `true` / `false` |
| number | decimal text |
| date | the ISO string already in the JSON |
| `undefined` key | omitted |

Array item names are fixed (never taken from user data): `students/student`, `activities/activity`, `items/item`, `purchases/purchase`, `badges/badge`, `owned/item`, `purchased/event`, `usedHistory/event`, `categories/category`, `byTier/badgeTier`, `mostPopular/popularBadge`, `mostPopularItems/popularItem`, `stageBreakdown/stage`, `distribution/rankShare`. An unmapped array key throws. Shop `totals.purchases` is a number, so it is `<purchases>1</purchases>`, not the purchase-log wrapper. Log rows are `<purchase>`.

Escape `& < > " '`. Drop XML 1.0-illegal characters (`U+0000–U+0008`, `U+000B`, `U+000C`, `U+000E–U+001F`, lone surrogates, `U+FFFE`, `U+FFFF`). A real surrogate pair (emoji) is kept.

```xml
<?xml version="1.0" encoding="UTF-8"?>
<report type="gamification" schemaVersion="1" generatedAt="2026-12-14T10:00:00.000Z">
  <generatedAt>2026-12-14T10:00:00.000Z</generatedAt>
  <group>
    <id>100007</id>
    <name>Quest Group</name>
  </group>
  <students>
    <student>
      <accountId>11</accountId>
      <rank nil="true"/>
    </student>
  </students>
</report>
```

```xml
<report type="shop" schemaVersion="1" generatedAt="2026-12-14T10:00:00.000Z">
  <totals>
    <purchases>1</purchases>
  </totals>
  <purchases>
    <purchase>
      <itemName>Potion</itemName>
      <price>12</price>
    </purchase>
  </purchases>
</report>
```

The second `purchases` element exists only when `detail=1` (the log array). Without it, only the numeric total is present.

```xml
<report type="completions" schemaVersion="1" generatedAt="2026-12-14T10:00:00.000Z">
  <schemaVersion>1</schemaVersion>
  <scope>
    <type>completions</type>
  </scope>
  <activities>
    <activity>
      <id>10</id>
      <name>Walk</name>
    </activity>
  </activities>
</report>
```

```xml
<report type="stage" schemaVersion="1" generatedAt="2026-12-14T10:00:00.000Z">
  <scope>
    <type>stage</type>
    <stage>
      <id>2</id>
      <name>Quest</name>
    </stage>
  </scope>
</report>
```

```xml
<report type="participant" schemaVersion="1" generatedAt="2026-12-14T10:00:00.000Z">
  <scope>
    <type>participant</type>
    <participant>
      <accountId>11</accountId>
      <surname>Kowalski</surname>
      <name>Jan</name>
    </participant>
  </scope>
</report>
```

## PDF

pdfmake `0.2.x` (`PdfPrinter`, CommonJS). `0.3` pulls fontkit 3, which is ESM and uses `import.meta`, so Jest cannot load it. Fonts are Roboto Regular and Bold under `assets/fonts/`, Apache-2.0 (`assets/fonts/LICENSE`). Italic styles point at those two files. Alpine has no system fonts; the service resolves `assets/fonts` from `src` (tests) and from `dist` (the image copies `assets/`).

A4 landscape for gamification, shop, completions, and stage. A4 portrait for a participant. Margins about 12 mm. Base font 8 pt, tables 7.5 pt. Running header: group · type · Warsaw date. Page number `Strona X / Y` or `Page X of Y` is only in the footer. The title line is followed by `Wygenerowano: DD.MM.YYYY, HH:MM (UTC+1)` / `Generated: … (UTC+2)` using the Warsaw offset at that instant. Group, shop, and completions titles already include the group name, so that name is not repeated. Stage and participant PDFs still print the group name under the title. Unfiltered PDFs print neither `Filtry` nor `Pokazano`. KPI rows are unbreakable. Participant tables split `Imię`, `Nazwisko`, `Pseudonim`. Tables repeat their header, do not split a row, and use a hairline plus a zebra fill. Cells longer than 200 characters are cut with `…`. Emoji and other missing glyphs (including `currencyEmoji`) are removed; the currency line uses the currency name. A lives label that is only emoji falls back to `Życia` / `Lives`. The matrix mark is `X` for completed and `-` otherwise (the check-mark glyph did not survive text extraction).

| Report | Contents |
| --- | --- |
| Gamification | Title `Raport grupy` / `Group report`, optional filters line, KPIs, rank distribution, participants (`Imię` / `Nazwisko` / `Pseudonim`, items legend), activities by stage, matrix in blocks of at most 14 columns with an A1…An legend, then shop totals and the item table (no purchase log, no revenue column), then **Statystyki grupy / Group statistics** (members, currency, badges with an `Odznaki` / `Badges` subheading, shop, stages, ranks, lives). Average completion includes `%`. |
| Shop | Totals, item table (unlisted and extra-life notes, no revenue column), purchase log when `detail=1` with separate name columns. |
| Completions / stage | Completion % per activity, then the same matrix with the three identity columns. |
| Participant | `Imię: … · Nazwisko: … · Pseudonim: …`. **Podsumowanie / Summary** with labeled Rank, Balance, Earned, Activities `x/y (%)`, Badges, and Items (owned/purchased/used). Empty activities still print `Brak aktywności.` / `No activities.` Completion dates are not queried. |

The student cap is 2000 on the assembled model, before PDF filters. A larger group returns `413`. Shop reports have no student list and are not capped that way.

### Gamification PDF filters

Same membership rules as `filterStudents` in the report page (`groupReportModel.js`). CSV, JSON, and XML ignore these query parameters, including invalid ones.

Search text is lower-cased, NFD-normalized, stripped of combining marks, then `ł→l`, `đ→d`, `ø→o`. That is not the file-name slug. `stageId` alone does not drop students; it only limits the incomplete check and the activity columns. Hidden activities stay in that check. `onlyIncomplete=1` with no stage keeps students whose `completed < total`. `rankId=none` keeps students with no rank.

Unknown rank id, unknown stage id, a non-numeric rank/stage id, and `onlyIncomplete` other than `0`, `1`, or absent are `400`.

Vectors (group with Żaneta, rank 3, incomplete on stage 20 and complete on a hidden stage-10 activity; Jan, no rank, complete overall, incomplete on that hidden activity):

| Query | Students |
| --- | --- |
| (none) | Żaneta, Jan |
| `q=lekawska` or `q=ZANETA` or `q=zaneta@example.test` | Żaneta |
| `rankId=3` | Żaneta |
| `rankId=none` | Jan |
| `onlyIncomplete=1` | Żaneta |
| `onlyIncomplete=0` or omitted | Żaneta, Jan |
| `stageId=20&onlyIncomplete=1` | Żaneta |
| `stageId=10&onlyIncomplete=1` | Jan |
| `stageId=10` | Żaneta, Jan |
| `rankId=99`, `rankId=nope`, `stageId=99`, `onlyIncomplete=2` | `400` |
