import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { parseEnv } from 'node:util';
import { Client } from 'pg';
import type { TestProject } from 'vitest/node';

declare module 'vitest' {
  export interface ProvidedContext {
    /** Connection string of the migrated test database; null when none is configured. */
    testDatabaseUrl: string | null;
  }
}

const API_ROOT = join(import.meta.dirname, '..');

/**
 * The suites that need Postgres run against TEST_DATABASE_URL: a database of its own, created
 * here if missing and migrated like production. Without the variable they are skipped, so
 * the rest of the tests need no database at all. In CI that would hide them, so there the
 * variable is required.
 */
export default async function setup(project: TestProject): Promise<void> {
  const url = process.env.TEST_DATABASE_URL || fromDotEnv();
  if (!url) {
    if (process.env.CI) {
      throw new Error('TEST_DATABASE_URL is not set. CI must run the tests that need a database.');
    }
    console.warn('\nTEST_DATABASE_URL is not set: the tests that need a database are skipped.\n');
    project.provide('testDatabaseUrl', null);
    return;
  }

  // The tests empty every table before each case.
  const name = decodeURIComponent(new URL(url).pathname.slice(1));
  if (!/^\w+_test$/.test(name)) {
    throw new Error('TEST_DATABASE_URL must name a database that ends in "_test".');
  }

  try {
    await createDatabaseIfMissing(url, name);
  } catch (error) {
    throw new Error(
      'Could not reach the test database. Start it with "npm run db:up", or unset ' +
        'TEST_DATABASE_URL to skip the tests that need it.',
      { cause: error },
    );
  }

  const prismaCli = createRequire(import.meta.url).resolve('prisma/build/index.js');
  execFileSync(process.execPath, [prismaCli, 'migrate', 'deploy'], {
    cwd: API_ROOT,
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });

  project.provide('testDatabaseUrl', url);
}

/** Only this one variable: the tests must not pick up the developer's API key from .env. */
function fromDotEnv(): string | undefined {
  try {
    const file = readFileSync(join(API_ROOT, '..', '..', '.env'), 'utf8');
    return parseEnv(file).TEST_DATABASE_URL || undefined;
  } catch {
    return undefined;
  }
}

async function createDatabaseIfMissing(url: string, name: string): Promise<void> {
  const maintenance = new URL(url);
  maintenance.pathname = '/postgres';
  const client = new Client({ connectionString: maintenance.toString() });
  await client.connect();
  try {
    const existing = await client.query('SELECT 1 FROM pg_database WHERE datname = $1', [name]);
    // The name passed the \w check above, so it is safe to put in the statement.
    if (existing.rowCount === 0) await client.query(`CREATE DATABASE "${name}"`);
  } finally {
    await client.end();
  }
}
