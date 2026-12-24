# Budget Plan Creator

Turns a small business's figures into next year's budget plan: where the money goes, what to
invest, what to save, what to cut, how big the emergency fund should be, and what to do if the
year goes badly. The plan can be downloaded as a PDF, HTML or Markdown report, and saved to an
account to see how it changes from one version to the next.

It is built for small business owners, founders, and the advisors and consultants who plan with
them.

## What you get

- **Budget allocation**: every cost category for next year, compared with this year and with a
  reference range for the industry.
- **Investment, savings and cutback recommendations**, ranked by priority, with the amount each
  one moves.
- **Emergency fund plan**: a target in months of running costs, the gap, and a monthly transfer.
- **Risk assessment and contingency**: the risks in the figures, four scenarios from an upside
  year to a severe downturn, and tiers of spending to pause if revenue falls short.
- **Review schedule**: what to check monthly, quarterly and yearly, and when to re-plan.
- **AI advisor** (optional): Claude reads the finished plan and writes an executive summary,
  tailored recommendations, risk commentary and review guidelines.
- **Reports** in PDF, HTML and Markdown.
- **Saved plans and history** (optional): with an account, a plan is saved as numbered
  versions. Each version keeps its inputs, the computed plan and the advisor's text, and the
  app shows what changed since the version before.

## How it works

The numbers and the words come from different places, on purpose.

1. A **budget engine** computes the plan. It is plain, deterministic TypeScript: the same input
   always gives the same plan, amounts are whole currency units so the parts add up exactly, and
   every rule is unit-tested.
2. The **AI advisor** receives the computed plan and writes text about it in a fixed JSON
   schema. It never produces the budget figures.

So the app works without an API key (the plan is then rule-based only), and a slow or failing
model call never blocks the plan: the plan appears at once and the advisor's sections fill in
when they arrive.

The database is optional in the same way. Without one, the app computes plans and reports and
stores nothing. With one (Postgres), people can create an account and save their plans.

## Quick start

You need Node.js 22.22 or later (the project is developed on Node 24).

```bash
npm install
npm run dev
```

Open http://localhost:5173. Use **Load sample business** to see a filled-in form.

### Turn on the AI advisor

Give the server a Claude API key before starting it:

```bash
cp .env.example .env    # then set ANTHROPIC_API_KEY in .env
```

Keys are created in the [Claude Console](https://platform.claude.com/). Each plan with AI
insights makes one model request, which costs money on that account.

A variable that is already set in your shell or your system settings wins over `.env`. If the
advisor answers that the key is invalid although `.env` holds a working one, look for an older
`ANTHROPIC_API_KEY` in your environment.

### Turn on accounts and saved plans

They need a Postgres database. With Docker installed, this starts one on port 5440 of your
machine and creates its tables:

```bash
npm run db:up
npm run db:migrate
```

`.env.example` already points `DATABASE_URL` at that database, so a `.env` copied from it turns
accounts on. Remove the line to run without a database. To use another Postgres server, set
`DATABASE_URL` to it and run `npm run db:migrate`. The project is tested with Postgres 17.

### Run with Docker

```bash
docker compose up --build
```

Open http://localhost:3000. This starts three things: the database, a one-off step that applies
the database migrations, and the app (one process: the API, which also serves the built web
app). `docker compose` reads the same `.env` file for the AI settings.

The database password defaults to `budget`, which is fine on your own machine because the
database port is published to that machine only. Set `DB_PASSWORD` before the first start for
anything else.

### Run the production build without Docker

```bash
npm run build
npm run db:migrate    # if DATABASE_URL is set
npm start
```

## Configuration

Every variable is optional. Set them in the environment or in `.env` at the repository root.

| Variable                  | Default              | What it does                                                                                           |
| ------------------------- | -------------------- | ------------------------------------------------------------------------------------------------------ |
| `ANTHROPIC_API_KEY`       | none                 | Turns on the AI advisor.                                                                               |
| `ANTHROPIC_MODEL`         | `claude-opus-5-5`    | The Claude model that writes the advice.                                                               |
| `AI_EFFORT`               | `medium`             | How hard the model thinks: `low`, `medium`, `high`, `xhigh` or `max`. Higher is slower and costs more. |
| `AI_ENABLED`              | on when a key is set | `true` or `false`, to force the advisor on or off.                                                     |
| `AI_MAX_TOKENS`           | `32000`              | Upper bound for one advisor answer, thinking included.                                                 |
| `AI_TIMEOUT_SECONDS`      | `180`                | How long to wait for the advisor.                                                                      |
| `AI_REQUESTS_PER_HOUR`    | `30`                 | Advisor requests one client address may make per hour.                                                 |
| `DATABASE_URL`            | none                 | A `postgresql://` connection string. Turns on accounts and saved plans.                                |
| `TEST_DATABASE_URL`       | none                 | A separate database for the tests that need one. Its name must end in `_test`.                         |
| `LOGIN_ATTEMPTS_PER_HOUR` | `30`                 | Sign-in and sign-up attempts one client address may make per hour.                                     |
| `TRUSTED_PROXIES`         | `0`                  | How many reverse proxies sit in front of the server. See below.                                        |
| `PORT`                    | `3000`               | Port the server listens on.                                                                            |
| `LOG_FORMAT`              | `json` in production | `json` or `text`.                                                                                      |

`docker compose` also reads `DB_PASSWORD` (default `budget`) and `DB_PORT` (default `5440`, the
port the database is published on for development).

### Behind a reverse proxy

Set `TRUSTED_PROXIES` to the number of proxies between the visitors and the server: `1` behind
a single nginx, Caddy or load balancer. The server then reads the visitor's address and
whether they came over HTTPS from the `X-Forwarded-For` and `X-Forwarded-Proto` headers the
proxy sets. The rate limits count per address, and the session cookie is `Secure` only over
HTTPS, so both depend on this.

Leave it at `0` when visitors connect to the server directly. Those headers then come from the
visitor, who could send a new address with every request to get around the rate limits, so
they are ignored. Behind a proxy with the setting left at `0`, all visitors count as one
address and share one rate limit, and the session cookie is not marked `Secure`.

## Accounts and saved plans

- **Accounts** are an email address and a password. Passwords are stored as scrypt hashes.
- **Sessions** last 30 days and live in the database. The browser holds a random token in an
  `HttpOnly`, `SameSite=Lax` cookie (also `Secure` over HTTPS); the database holds only a hash
  of it, so a copy of the database cannot be used to sign in.
- **A saved plan** is a list of versions. Saving a changed plan adds a version; the earlier
  ones stay as they were. A version stores the inputs, the plan as it was computed that day,
  and the advisor's text if there was any. Reports of a saved version are rendered from what
  was stored, so they do not change when the engine's rules do.
- **The server computes what it stores.** As with reports, the browser sends the inputs, not
  the plan.
- An account can hold 100 plans, and a plan 100 versions.
- Signing out clears the form in that browser.

The schema is in [apps/api/prisma/schema.prisma](apps/api/prisma/schema.prisma), and the
migrations next to it. To change it, edit the schema and run
`npm run db:migrate:dev -w apps/api -- --name what_changed`, which writes a new migration and
applies it to your development database.

## API

Computing a plan, the advisor and the reports store nothing. The web app keeps a draft of the
form in the browser's local storage.

| Method and path             | Body                   | Answer                                                              |
| --------------------------- | ---------------------- | ------------------------------------------------------------------- |
| `GET /api/health`           |                        | `{ "status": "ok" }`                                                |
| `GET /api/meta`             |                        | Whether the AI advisor and accounts are on, and which model writes. |
| `POST /api/plans`           | the budget input       | The computed plan.                                                  |
| `POST /api/plans/insights`  | the budget input       | The advisor's text for that plan. Slow, and rate limited.           |
| `POST /api/reports/:format` | `{ input, insights? }` | The report as a file. `format` is `pdf`, `html` or `md`.            |

The report endpoint recomputes the plan from the input, so a client cannot put its own figures
into a report.

With a database, these are added. The `saved-plans` routes need the session cookie that
signing in sets, and each account sees only its own plans.

| Method and path                                             | Body                          | Answer                                             |
| ----------------------------------------------------------- | ----------------------------- | -------------------------------------------------- |
| `GET /api/auth/session`                                     |                               | `{ user }`, or `{ "user": null }` when signed out. |
| `POST /api/auth/register`                                   | `{ email, password }`         | The new account, signed in.                        |
| `POST /api/auth/login`                                      | `{ email, password }`         | The account, signed in.                            |
| `POST /api/auth/logout`                                     |                               | Nothing (204).                                     |
| `GET /api/saved-plans`                                      |                               | The account's plans, latest first.                 |
| `POST /api/saved-plans`                                     | `{ input, insights?, note? }` | A new plan with its first version.                 |
| `GET /api/saved-plans/:id`                                  |                               | The plan and a summary of every version.           |
| `DELETE /api/saved-plans/:id`                               |                               | Nothing (204). Deletes every version.              |
| `POST /api/saved-plans/:id/versions`                        | `{ input, insights?, note? }` | The plan, with the new version added.              |
| `GET /api/saved-plans/:id/versions/:number`                 |                               | One version: inputs, plan and advisor's text.      |
| `PUT /api/saved-plans/:id/versions/:number/insights`        | the advisor's answer          | Stores advice that arrived after the save.         |
| `GET /api/saved-plans/:id/versions/:number/reports/:format` |                               | The report of that version as a file.              |

[samples/budget-input.json](samples/budget-input.json) is a complete input. With the server on
port 3000:

```bash
# The plan
curl -s -H 'Content-Type: application/json' -d @samples/budget-input.json \
  http://localhost:3000/api/plans

# The PDF report
jq '{input: .}' samples/budget-input.json |
  curl -s -H 'Content-Type: application/json' -d @- \
    http://localhost:3000/api/reports/pdf -o budget-plan.pdf
```

Errors always have the same shape:

```json
{ "statusCode": 400, "code": "VALIDATION_ERROR", "message": "…", "issues": [] }
```

## Project layout

```
packages/shared     Types, validation schemas (zod), formatters and the version comparison
apps/api            NestJS API
  prisma            Database schema and migrations
  src/engine        The budget engine: projections, cutbacks, surplus split, risks, scenarios
  src/advisor       The Claude request, its prompt and its error handling
  src/reports       One report document, rendered to PDF, HTML and Markdown
  src/auth          Accounts: password hashing, sessions, the sign-in routes
  src/saved-plans   Saved plans and their versions
  src/db            The database connection
apps/web            React app (Vite)
  src/form          The four-step input form
  src/plan          The plan dashboard
  src/pages         The pages: planner, sign-in, my plans, a saved plan and its history
  src/planner       The plan being worked on, kept while moving between pages
  src/session       Who is signed in
samples             A sample input for the API
```

## Scripts

| Command              | What it does                                                     |
| -------------------- | ---------------------------------------------------------------- |
| `npm run dev`        | API on port 3000 and web app on port 5173, both reloading.       |
| `npm run db:up`      | Starts the development database in Docker (port 5440).           |
| `npm run db:migrate` | Applies the database migrations to `DATABASE_URL`.               |
| `npm test`           | Unit and end-to-end tests of both apps (Vitest).                 |
| `npm run typecheck`  | TypeScript, all packages.                                        |
| `npm run lint`       | oxlint.                                                          |
| `npm run format`     | Prettier.                                                        |
| `npm run build`      | Production build of the shared package, the web app and the API. |
| `npm run ci`         | Everything the CI workflow checks, in the same order.            |

The tests never call Claude; they use a stand-in client. The tests of accounts and saved plans
run against a real Postgres, the one in `TEST_DATABASE_URL`: they create that database if it
is missing, apply the migrations and empty its tables as they go. Without the variable those
tests are skipped and the rest still run. GitHub Actions runs every check with a database, then
starts the app with `docker compose` and smoke-tests it, an account and a saved plan included.

## Limits to know about

- **Reference ranges are rules of thumb**, not audited industry statistics. They are defined in
  [apps/api/src/engine/benchmarks.ts](apps/api/src/engine/benchmarks.ts); replace them with
  sourced benchmarks before relying on them for real advice.
- **Taxes are not modelled.** Profit figures are before tax.
- **The plan supports planning; it is not regulated financial, tax or legal advice.** The app
  and every report say so too.
- **Accounts are basic.** Anyone who can reach the server can create one. Email addresses are
  not verified, there is no password reset and no way to delete an account from the app. Add
  those before opening the app to the public.
- **Computing a plan needs no account.** Only saving does. Anyone who can reach the server can
  compute plans and, within the rate limit, use the AI advisor on your key.
- **Saved figures are stored as plain data** in Postgres. Protect the database and its backups
  as you would the business's books.
- **Rate limits are kept in memory**, per server process, for the advisor and for sign-in
  attempts. They reset on restart and are not shared between several instances. They count
  per client address, which behind a reverse proxy is right only when `TRUSTED_PROXIES` is set.
- **The advisor can slip on arithmetic.** It is told to cite the plan's figures, but a sum it
  works out itself can be wrong. The tables and figures of the plan are computed and are the
  ones to trust.
- **Model fallback is on.** If the model declines a request, the Claude API may answer it with
  another model (the `server-side-fallback-2026-07-01` beta, set in
  [apps/api/src/advisor/advisor.service.ts](apps/api/src/advisor/advisor.service.ts)). The
  response says which model wrote the text. Remove the `betas` and `fallbacks` lines to turn it
  off.
- **Prisma is pinned to version 7.** Prisma 8 is a rewrite with different packages; moving to
  it is a migration of its own. `npm audit` reports advisories in packages that only the Prisma
  command-line tool uses. That tool runs migrations and is not installed in the app's Docker
  image.

## License

[MIT](LICENSE).
