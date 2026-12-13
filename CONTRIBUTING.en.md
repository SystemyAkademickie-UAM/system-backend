# Contributing: branches and deployment

[Polski](CONTRIBUTING.pl.md)

## Long-lived branches

| Branch | Role | Docker image | Where it runs |
|---|---|---|---|
| `developer` | Integration of sprint work, everything new | `:developer` (+ `:sha-<commit>`) | the team's playground (test server), updated automatically |
| `main` | Only what the client has approved, i.e. what runs in production | `:stable` (+ `:sha-<commit>`) | production **maq.wmi.amu.edu.pl**, deployed **manually** in maq-cc |

`old/production-2026-12-01` is an archive. Never merge into it or from it.

## What do I do?

| I want to… | Branch from | PR into | After merge |
|---|---|---|---|
| New feature / sprint task | `developer` → `feature/<name>` | `developer` | appears on the playground by itself |
| Small fix for new features | `developer` → `fix/<name>` | `developer` | same |
| **Hotfix** for production (client consent required) | `main` → `hotfix/<name>` | `main` | **right away** a PR `main → developer`; production only manually: maq-cc → Deploy |
| New release for the client (client approved) | — | `developer → main` (**merge commit**), tag `vX.Y.Z` | `:stable`, then manually in production |
| Update my branch | — | `git merge origin/developer` into your `feature/*` | — |

## Rules

1. One direction: features go `feature → developer → main`; hotfixes go `hotfix → main → developer`.
2. Anything merged into `main` means the client has agreed. No PR into `main` without consent.
3. Release PRs (`developer → main`) and back-merge PRs (`main → developer`) use **"Create a merge commit"** only (no squash, no rebase). Feature PRs into `developer` may be squashed.
4. A hotfix has exactly one PR into `main`, followed immediately by a PR `main → developer`.
5. Update shared branches with `git merge`, not `rebase`.
6. Every PR must pass the `CI / test-and-build` check.
7. Database migrations only **add** (new tables, columns, indexes). Never edit a migration that has already been merged, and never drop or rename anything without agreeing on it with the team. CI job `test-and-build` runs `scripts/check-migrations-additive.mjs` and rejects a new or edited migration whose `up()` SQL contains `DROP TABLE`, `DROP COLUMN`, `RENAME`, `ALTER COLUMN … TYPE`, `TRUNCATE`, or `DELETE FROM` without `WHERE`, unless the file contains `// allow-destructive: <reason>`.
8. New migrations are named `<Name>00000000000NN` with the next sequential number (the next one is **0044**); use `npm run migration:new -- <slug>`. Never use `Date.now()` or other timestamps.

## Quick commands

```bash
# start a task
git fetch origin
git switch -c feature/my-task origin/developer

# keep it up to date
git fetch origin && git merge origin/developer

# hotfix
git switch -c hotfix/my-fix origin/main
# after the PR into main is merged: open a PR main → developer
```
