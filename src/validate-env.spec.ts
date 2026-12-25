import { BACKUP_ENCRYPTION_KEY_ENV } from './constants/backup-constants';
import { SAML_JWT_SECRET_MIN_LENGTH } from './constants/saml-constants';
import {
  SESSION_HMAC_SECRET_ENV_KEY,
  SESSION_HMAC_SECRET_LEGACY_ENV_KEY,
  SESSION_HMAC_SECRET_MIN_LENGTH,
} from './constants/session-constants';
import {
  assertDatabaseEnv,
  assertRequiredEnv,
  DATABASE_ENV_KEYS,
  isNonEmptyString,
  REQUIRED_STRING_ENV_KEYS,
} from './validate-env';

/** Non-config placeholder: tests presence checks only, not real env values. */
const PRESENT = 'present';

const LONG_SECRET = 'a'.repeat(SESSION_HMAC_SECRET_MIN_LENGTH);

const HMAC_ENV_KEYS = [
  SESSION_HMAC_SECRET_ENV_KEY,
  SESSION_HMAC_SECRET_LEGACY_ENV_KEY,
  BACKUP_ENCRYPTION_KEY_ENV,
] as const;

function setMinimalValidRequiredEnv(overrides: Record<string, string | undefined> = {}): void {
  for (const key of REQUIRED_STRING_ENV_KEYS) {
    process.env[key] = PRESENT;
  }
  process.env.CORS_ORIGIN = 'https://app.example.test';
  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined) {
      delete process.env[key];
    } else {
      process.env[key] = value;
    }
  }
}

describe('validate-env', () => {
  const originalEnv = { ...process.env };
  const touchedKeys = new Set<string>();

  beforeEach(() => {
    touchedKeys.clear();
    for (const key of [...REQUIRED_STRING_ENV_KEYS, ...HMAC_ENV_KEYS, 'CORS_ORIGIN']) {
      touchedKeys.add(key);
    }
  });

  afterEach(() => {
    for (const key of touchedKeys) {
      const originalValue = originalEnv[key];
      if (originalValue === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = originalValue;
      }
    }
  });

  describe('isNonEmptyString', () => {
    it('returns false for empty or whitespace-only values', () => {
      expect(isNonEmptyString(undefined)).toBe(false);
      expect(isNonEmptyString('')).toBe(false);
      expect(isNonEmptyString('   ')).toBe(false);
    });

    it('returns true for non-empty trimmed strings', () => {
      expect(isNonEmptyString(PRESENT)).toBe(true);
      expect(isNonEmptyString(`  ${PRESENT}  `)).toBe(true);
    });
  });

  describe('assertDatabaseEnv', () => {
    it('passes when all DATABASE_* vars are set', () => {
      for (const key of DATABASE_ENV_KEYS) {
        process.env[key] = PRESENT;
      }
      expect(() => assertDatabaseEnv()).not.toThrow();
    });

    it('throws listing missing DATABASE_* keys', () => {
      for (const key of DATABASE_ENV_KEYS) {
        process.env[key] = PRESENT;
      }
      process.env.DATABASE_HOST = '';
      delete process.env.DATABASE_PASSWORD;
      expect(() => assertDatabaseEnv()).toThrow(/DATABASE_HOST/);
      expect(() => assertDatabaseEnv()).toThrow(/DATABASE_PASSWORD/);
    });
  });

  describe('assertRequiredEnv', () => {
    it('passes when all required keys are present', () => {
      setMinimalValidRequiredEnv();
      expect(() => assertRequiredEnv()).not.toThrow();
    });

    it('throws when a required SAML string is missing', () => {
      setMinimalValidRequiredEnv({ SAML_JWT_SECRET: '  ' });
      expect(() => assertRequiredEnv()).toThrow(/SAML_JWT_SECRET/);
    });

    it('throws when a SAML cert path is missing', () => {
      setMinimalValidRequiredEnv({ SAML_SP_CERT_PATH: undefined });
      expect(() => assertRequiredEnv()).toThrow(/SAML_SP_CERT_PATH/);
    });

    it('requires either HMAC secret in production when neither is set', () => {
      setMinimalValidRequiredEnv({
        NODE_ENV: 'production',
        [SESSION_HMAC_SECRET_ENV_KEY]: undefined,
        [SESSION_HMAC_SECRET_LEGACY_ENV_KEY]: undefined,
      });
      expect(() => assertRequiredEnv()).toThrow(/SESSION_HMAC_SECRET/);
      expect(() => assertRequiredEnv()).toThrow(/API_TOKEN_HMAC_SECRET/);
    });

    it('accepts SESSION_HMAC_SECRET alone in production', () => {
      setMinimalValidRequiredEnv({
        NODE_ENV: 'production',
        SAML_JWT_SECRET: LONG_SECRET,
        [BACKUP_ENCRYPTION_KEY_ENV]: LONG_SECRET,
        [SESSION_HMAC_SECRET_ENV_KEY]: LONG_SECRET,
        [SESSION_HMAC_SECRET_LEGACY_ENV_KEY]: undefined,
      });
      expect(() => assertRequiredEnv()).not.toThrow();
    });

    it('accepts legacy API_TOKEN_HMAC_SECRET alone in production', () => {
      setMinimalValidRequiredEnv({
        NODE_ENV: 'production',
        SAML_JWT_SECRET: LONG_SECRET,
        [BACKUP_ENCRYPTION_KEY_ENV]: LONG_SECRET,
        [SESSION_HMAC_SECRET_ENV_KEY]: undefined,
        [SESSION_HMAC_SECRET_LEGACY_ENV_KEY]: LONG_SECRET,
      });
      expect(() => assertRequiredEnv()).not.toThrow();
    });

    it('uses SESSION_HMAC_SECRET when both secrets are set', () => {
      setMinimalValidRequiredEnv({
        NODE_ENV: 'production',
        SAML_JWT_SECRET: LONG_SECRET,
        [BACKUP_ENCRYPTION_KEY_ENV]: LONG_SECRET,
        [SESSION_HMAC_SECRET_ENV_KEY]: LONG_SECRET,
        [SESSION_HMAC_SECRET_LEGACY_ENV_KEY]: 'short',
      });
      expect(() => assertRequiredEnv()).not.toThrow();

      setMinimalValidRequiredEnv({
        NODE_ENV: 'production',
        SAML_JWT_SECRET: LONG_SECRET,
        [BACKUP_ENCRYPTION_KEY_ENV]: LONG_SECRET,
        [SESSION_HMAC_SECRET_ENV_KEY]: 'short',
        [SESSION_HMAC_SECRET_LEGACY_ENV_KEY]: LONG_SECRET,
      });
      expect(() => assertRequiredEnv()).toThrow(/SESSION_HMAC_SECRET/);
      expect(() => assertRequiredEnv()).toThrow(/API_TOKEN_HMAC_SECRET/);
    });

    it('requires minimum HMAC secret length in production', () => {
      setMinimalValidRequiredEnv({
        NODE_ENV: 'production',
        [SESSION_HMAC_SECRET_ENV_KEY]: undefined,
        [SESSION_HMAC_SECRET_LEGACY_ENV_KEY]: 'short',
      });
      expect(() => assertRequiredEnv()).toThrow(
        new RegExp(`min ${SESSION_HMAC_SECRET_MIN_LENGTH} characters`),
      );
    });

    it('does not require an HMAC secret outside production', () => {
      setMinimalValidRequiredEnv({
        NODE_ENV: 'development',
        [SESSION_HMAC_SECRET_ENV_KEY]: undefined,
        [SESSION_HMAC_SECRET_LEGACY_ENV_KEY]: undefined,
      });
      expect(() => assertRequiredEnv()).not.toThrow();
    });

    it('requires CORS_ORIGIN in production', () => {
      setMinimalValidRequiredEnv({
        NODE_ENV: 'production',
        SAML_JWT_SECRET: LONG_SECRET,
        [BACKUP_ENCRYPTION_KEY_ENV]: LONG_SECRET,
        [SESSION_HMAC_SECRET_ENV_KEY]: LONG_SECRET,
        CORS_ORIGIN: undefined,
      });
      expect(() => assertRequiredEnv()).toThrow(/CORS_ORIGIN/);
    });

    it('does not require CORS_ORIGIN outside production', () => {
      setMinimalValidRequiredEnv({
        NODE_ENV: 'development',
        CORS_ORIGIN: undefined,
      });
      expect(() => assertRequiredEnv()).not.toThrow();
    });

    it('requires minimum SAML_JWT_SECRET length in production', () => {
      setMinimalValidRequiredEnv({
        NODE_ENV: 'production',
        [SESSION_HMAC_SECRET_ENV_KEY]: LONG_SECRET,
        [SESSION_HMAC_SECRET_LEGACY_ENV_KEY]: undefined,
        SAML_JWT_SECRET: 'short',
      });
      expect(() => assertRequiredEnv()).toThrow(
        new RegExp(`SAML_JWT_SECRET \\(min ${SAML_JWT_SECRET_MIN_LENGTH} characters`),
      );
    });
  });
});
