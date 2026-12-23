# Budget Plan Creator

Turns a small business's figures into next year's budget plan: where the money goes, what to
invest, what to save, what to cut, how big the emergency fund should be, and what to do if the
year goes badly. The plan can be downloaded as a PDF, HTML or Markdown report.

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

## Quick start

You need Node.js 22.18 or later (the project is developed on Node 24).

```bash
npm install
npm run dev
```

Open http://localhost:5173. Use **Load sample business** to see a filled-in form.

To turn on the AI advisor, give the server a Claude API key before starting it:

```bash
cp .env.example .env    # then set ANTHROPIC_API_KEY in .env
```

Keys are created in the [Claude Console](https://platform.claude.com/). Each plan with AI
insights makes one model request, which costs money on that account.

### Run with Docker

```bash
docker compose up --build
```

Open http://localhost:3000. The image contains one process: the API, which also serves the
built web app. `docker compose` reads the same `.env` file.

### Run the production build without Docker

```bash
npm run build
npm start
```

## Configuration

Every variable is optional. Set them in the environment or in `.env` at the repository root.

| Variable               | Default              | What it does                                                                                           |
| ---------------------- | -------------------- | ------------------------------------------------------------------------------------------------------ |
| `ANTHROPIC_API_KEY`    | none                 | Turns on the AI advisor.                                                                               |
| `ANTHROPIC_MODEL`      | `claude-opus-5-5`    | The Claude model that writes the advice.                                                               |
| `AI_EFFORT`            | `medium`             | How hard the model thinks: `low`, `medium`, `high`, `xhigh` or `max`. Higher is slower and costs more. |
| `AI_ENABLED`           | on when a key is set | `true` or `false`, to force the advisor on or off.                                                     |
| `AI_MAX_TOKENS`        | `32000`              | Upper bound for one advisor answer, thinking included.                                                 |
| `AI_TIMEOUT_SECONDS`   | `180`                | How long to wait for the advisor.                                                                      |
| `AI_REQUESTS_PER_HOUR` | `30`                 | Advisor requests one client address may make per hour.                                                 |
| `PORT`                 | `3000`               | Port the server listens on.                                                                            |
| `LOG_FORMAT`           | `json` in production | `json` or `text`.                                                                                      |

## API

The API is stateless: nothing is stored on the server. The web app keeps a draft of the form in
the browser's local storage.

| Method and path             | Body                   | Answer                                                    |
| --------------------------- | ---------------------- | --------------------------------------------------------- |
| `GET /api/health`           |                        | `{ "status": "ok" }`                                      |
| `GET /api/meta`             |                        | Whether the AI advisor is on, and which model writes.     |
| `POST /api/plans`           | the budget input       | The computed plan.                                        |
| `POST /api/plans/insights`  | the budget input       | The advisor's text for that plan. Slow, and rate limited. |
| `POST /api/reports/:format` | `{ input, insights? }` | The report as a file. `format` is `pdf`, `html` or `md`.  |

The report endpoint recomputes the plan from the input, so a client cannot put its own figures
into a report.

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
packages/shared   Types, validation schemas (zod) and formatters used by both apps
apps/api          NestJS API
  src/engine      The budget engine: projections, cutbacks, surplus split, risks, scenarios
  src/advisor     The Claude request, its prompt and its error handling
  src/reports     One report document, rendered to PDF, HTML and Markdown
apps/web          React app (Vite)
  src/form        The four-step input form
  src/plan        The plan dashboard
samples           A sample input for the API
```

## Scripts

| Command             | What it does                                                     |
| ------------------- | ---------------------------------------------------------------- |
| `npm run dev`       | API on port 3000 and web app on port 5173, both reloading.       |
| `npm test`          | Unit and end-to-end tests of both apps (Vitest).                 |
| `npm run typecheck` | TypeScript, all packages.                                        |
| `npm run lint`      | oxlint.                                                          |
| `npm run format`    | Prettier.                                                        |
| `npm run build`     | Production build of the shared package, the web app and the API. |
| `npm run ci`        | Everything the CI workflow checks, in the same order.            |

The tests never call Claude; they use a stand-in client. GitHub Actions runs the checks and
then builds the Docker image and smoke-tests it.

## Limits to know about

- **Reference ranges are rules of thumb**, not audited industry statistics. They are defined in
  [apps/api/src/engine/benchmarks.ts](apps/api/src/engine/benchmarks.ts); replace them with
  sourced benchmarks before relying on them for real advice.
- **Taxes are not modelled.** Profit figures are before tax.
- **The plan supports planning; it is not regulated financial, tax or legal advice.** The app
  and every report say so too.
- **No accounts and no storage.** Anyone who can reach the server can use it, and plans are not
  saved. Put it behind your own authentication before exposing it to the internet.
- **The advisor rate limit is kept in memory**, per server process. It resets on restart and is
  not shared between several instances.
- **Model fallback is on.** If the model declines a request, the Claude API may answer it with
  another model (the `server-side-fallback-2026-07-01` beta, set in
  [apps/api/src/advisor/advisor.service.ts](apps/api/src/advisor/advisor.service.ts)). The
  response says which model wrote the text. Remove the `betas` and `fallbacks` lines to turn it
  off.
