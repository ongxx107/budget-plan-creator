import { join } from 'node:path';
import { defineConfig } from 'prisma/config';

// The Prisma CLI runs from apps/api; .env lives at the repository root. Variables that are
// already set win, as in the app.
try {
  process.loadEnvFile(join(process.cwd(), '..', '..', '.env'));
} catch {
  // No .env file.
}

// Prisma 8 is a different product line; this project stays on 7 until it chooses to move.
process.env.PRISMA_HIDE_UPDATE_MESSAGE ??= 'true';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: { path: 'prisma/migrations' },
  // Empty is fine for `prisma generate`, which never connects.
  datasource: { url: process.env.DATABASE_URL ?? '' },
});
