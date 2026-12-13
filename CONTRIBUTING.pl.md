# Współpraca: gałęzie i wdrażanie

[English](CONTRIBUTING.en.md)

## Gałęzie stałe

| Gałąź | Rola | Obraz Docker | Gdzie działa |
|---|---|---|---|
| `developer` | Integracja prac ze sprintów, wszystko nowe | `:developer` (+ `:sha-<commit>`) | playground zespołu (serwer testowy), aktualizuje się automatycznie |
| `main` | Tylko to, co zatwierdził klient, czyli to, co działa na produkcji | `:stable` (+ `:sha-<commit>`) | produkcja **maq.wmi.amu.edu.pl**, wdrażana **ręcznie** w maq-cc |

`old/production-2026-12-01` to archiwum. Nigdy nie mergujemy do niej ani z niej.

## Co mam zrobić?

| Chcę… | Gałąź od | PR do | Po merge |
|---|---|---|---|
| Nowa funkcja / zadanie ze sprintu | `developer` → `feature/<nazwa>` | `developer` | sama pojawia się na playgroundzie |
| Drobna poprawka do nowych funkcji | `developer` → `fix/<nazwa>` | `developer` | to samo |
| **Hotfix** na produkcję (wymagana zgoda klienta) | `main` → `hotfix/<nazwa>` | `main` | **od razu** PR `main → developer`; na produkcję tylko ręcznie: maq-cc → Deploy |
| Nowe wydanie dla klienta (klient zatwierdził) | — | `developer → main` (**merge commit**), tag `vX.Y.Z` | `:stable`, potem ręcznie na produkcję |
| Zaktualizować swoją gałąź | — | `git merge origin/developer` do swojej `feature/*` | — |

## Zasady

1. Jeden kierunek: funkcje idą `feature → developer → main`; hotfixy idą `hotfix → main → developer`.
2. Merge do `main` oznacza, że klient wyraził zgodę. Bez zgody nie ma PR do `main`.
3. PR wydania (`developer → main`) i PR back-merge (`main → developer`) tylko jako **„Create a merge commit”** (bez squash i bez rebase). PR z funkcjami do `developer` można squashować.
4. Hotfix ma dokładnie jeden PR do `main`, a zaraz po nim PR `main → developer`.
5. Wspólne gałęzie aktualizujemy przez `git merge`, nie `rebase`.
6. Każdy PR musi przejść check `CI / test-and-build`.
7. Migracje bazy danych tylko **dodają** (nowe tabele, kolumny, indeksy). Nie edytujemy migracji, która jest już zmergowana, i niczego nie usuwamy ani nie zmieniamy nazw bez uzgodnienia z zespołem. Job CI `test-and-build` uruchamia `scripts/check-migrations-additive.mjs` i odrzuca nową lub zmienioną migrację, której SQL w `up()` zawiera `DROP TABLE`, `DROP COLUMN`, `RENAME`, `ALTER COLUMN … TYPE`, `TRUNCATE` albo `DELETE FROM` bez `WHERE`, chyba że plik zawiera `// allow-destructive: <powód>`.
8. Nowe migracje nazywamy `<Nazwa>00000000000NN` z kolejnym numerem (następny to **0044**); używaj `npm run migration:new -- <slug>`. Nigdy `Date.now()` ani innych znaczników czasu.

## Szybkie komendy

```bash
# początek zadania
git fetch origin
git switch -c feature/moje-zadanie origin/developer

# aktualizacja
git fetch origin && git merge origin/developer

# hotfix
git switch -c hotfix/moja-poprawka origin/main
# po zmergowaniu PR do main: otwórz PR main → developer
```
