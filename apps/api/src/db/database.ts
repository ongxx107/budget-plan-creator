import { PrismaPg } from '@prisma/adapter-pg';
import {
  Inject,
  Injectable,
  Logger,
  type OnModuleDestroy,
  type OnModuleInit,
  ServiceUnavailableException,
} from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../config.js';
import { Prisma, PrismaClient } from '../generated/prisma/client.js';

/**
 * The connection to Postgres, when the server has one. Accounts and saved plans need it;
 * computing a plan, the advisor and the reports do not, so the app also runs without.
 */
@Injectable()
export class Database implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(Database.name);
  private readonly prisma: PrismaClient | null;

  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    this.prisma = config.database.url
      ? new PrismaClient({ adapter: new PrismaPg({ connectionString: config.database.url }) })
      : null;
  }

  get enabled(): boolean {
    return this.prisma !== null;
  }

  /** The Prisma client. Answers 503 on a server without a database. */
  get client(): PrismaClient {
    if (!this.prisma) {
      throw new ServiceUnavailableException({
        code: 'ACCOUNTS_DISABLED',
        message: 'Accounts and saved plans are not set up on this server.',
      });
    }
    return this.prisma;
  }

  /** For routes that need the database: fail with the 503 above before anything else. */
  assertEnabled(): void {
    void this.client;
  }

  /**
   * A database that cannot be reached, or one without its tables, should stop the server at
   * startup with a line that says what to do, not fail the first sign-in.
   */
  async onModuleInit(): Promise<void> {
    if (!this.prisma) return;
    try {
      // A query on the newest table, so it also shows whether the migrations have run.
      await this.prisma.planVersion.findFirst({ select: { id: true, hasInsights: true } });
    } catch (error) {
      this.logger.error(
        isSchemaBehind(error)
          ? 'The database is missing tables or columns. Apply the migrations: npm run db:migrate'
          : 'Could not connect to the database. Check DATABASE_URL (npm run db:up starts the ' +
              'local one), or unset it to run without accounts and saved plans.',
      );
      throw error;
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.prisma?.$disconnect();
  }
}

/** Prisma's codes for a table (P2021) or a column (P2022) that does not exist. */
function isSchemaBehind(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    (error.code === 'P2021' || error.code === 'P2022')
  );
}
