import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

type DestructiveHit = { rule: string; excerpt: string };

function findDestructiveStatements(source: string): DestructiveHit[] {
  const moduleUrl = pathToFileURL(path.join(__dirname, 'check-migrations-additive.mjs')).href;
  const output = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `import { findDestructiveStatements } from ${JSON.stringify(moduleUrl)};
       process.stdout.write(JSON.stringify(findDestructiveStatements(${JSON.stringify(source)})));`,
    ],
    { encoding: 'utf8' },
  );
  return JSON.parse(output) as DestructiveHit[];
}

const UP_AND_DOWN = `
const UP_SQL = \`
CREATE TABLE IF NOT EXISTS education.example (id int);
\`.trim();

const DOWN_SQL = \`
DROP TABLE IF EXISTS education.example;
\`.trim();

export class Example0000000000099 {
  public async up(): Promise<void> {
    await queryRunner.query(UP_SQL);
  }
  public async down(): Promise<void> {
    await queryRunner.query(DOWN_SQL);
  }
}
`;

describe('findDestructiveStatements', () => {
  it('ignores DROP TABLE in down() and DOWN_SQL', () => {
    expect(findDestructiveStatements(UP_AND_DOWN)).toEqual([]);
  });

  it('flags DROP TABLE in the up() SQL constant', () => {
    const source = UP_AND_DOWN.replace(
      'CREATE TABLE IF NOT EXISTS education.example (id int);',
      'DROP TABLE education.example;',
    );
    expect(findDestructiveStatements(source).map((hit) => hit.rule)).toEqual(['DROP TABLE']);
  });

  it('flags DROP COLUMN, RENAME, ALTER COLUMN TYPE, and TRUNCATE in up()', () => {
    const source = `
      export class Example0000000000099 {
        public async up(): Promise<void> {
          await queryRunner.query(\`
            ALTER TABLE education.example DROP COLUMN title;
            ALTER TABLE education.example RENAME COLUMN title TO name;
            ALTER TABLE education.example ALTER COLUMN title TYPE text;
            TRUNCATE education.example;
          \`);
        }
        public async down(): Promise<void> {
          await queryRunner.query('DROP TABLE education.example');
        }
      }
    `;
    expect(findDestructiveStatements(source).map((hit) => hit.rule)).toEqual([
      'DROP COLUMN',
      'RENAME',
      'ALTER COLUMN TYPE',
      'TRUNCATE',
    ]);
  });

  it('flags ALTER COLUMN … SET DATA TYPE', () => {
    const source = `
      public async up(): Promise<void> {
        await queryRunner.query('ALTER TABLE education.example ALTER COLUMN title SET DATA TYPE text');
      }
    `;
    expect(findDestructiveStatements(source).map((hit) => hit.rule)).toContain('ALTER COLUMN TYPE');
  });

  it('flags DELETE FROM without WHERE and allows DELETE FROM with WHERE', () => {
    const bare = `
      public async up(): Promise<void> {
        await queryRunner.query('DELETE FROM education.example');
      }
    `;
    const filtered = `
      public async up(): Promise<void> {
        await queryRunner.query('DELETE FROM education.example WHERE id = 1');
      }
    `;
    expect(findDestructiveStatements(bare).map((hit) => hit.rule)).toEqual([
      'DELETE FROM without WHERE',
    ]);
    expect(findDestructiveStatements(filtered)).toEqual([]);
  });

  it('allows a file that contains // allow-destructive: <reason>', () => {
    const source = `
      // allow-destructive: client agreed to drop the unused table
      const UP_SQL = \`DROP TABLE education.example;\`;
      public async up(): Promise<void> {
        await queryRunner.query(UP_SQL);
      }
    `;
    expect(findDestructiveStatements(source)).toEqual([]);
  });

  it('does not treat an empty allow-destructive comment as an exemption', () => {
    const source = `
      // allow-destructive:
      public async up(): Promise<void> {
        await queryRunner.query('DROP TABLE education.example');
      }
    `;
    expect(findDestructiveStatements(source).map((hit) => hit.rule)).toEqual(['DROP TABLE']);
  });

  it('does not flag DROP INDEX in an existing additive migration', () => {
    const migrationPath = path.join(
      __dirname,
      '../src/database/migrations/0000000000043-group-statistics-indexes.migration.ts',
    );
    const source = readFileSync(migrationPath, 'utf8');
    expect(findDestructiveStatements(source)).toEqual([]);
  });
});

describe('check-migrations-additive CLI', () => {
  it('exits 0 when the branch adds no migration files', () => {
    const scriptPath = path.join(__dirname, 'check-migrations-additive.mjs');
    expect(() => execFileSync('node', [scriptPath], { encoding: 'utf8', stdio: 'pipe' })).not.toThrow();
  });
});
