import type {
  AccountUser,
  AdvisorInsights,
  ApiErrorBody,
  AuthResponse,
  BudgetInput,
  BudgetPlan,
  Credentials,
  InsightsResponse,
  MetaResponse,
  PlanVersionDetail,
  PlanVersionSummary,
  ReportFormat,
  SavedPlanDetail,
  SavedPlansResponse,
  SavedPlanSummary,
  SavePlanRequest,
  SessionResponse,
  ValidationIssue,
} from '@budget-plan/shared';

/** Any failed API call: the server's coded error, or a network failure (status 0). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly issues: ValidationIssue[];

  constructor(status: number, code: string, message: string, issues: ValidationIssue[] = []) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.issues = issues;
  }
}

export function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

async function call(path: string, init: RequestInit = {}): Promise<Response> {
  let response: Response;
  try {
    response = await fetch(`/api${path}`, init);
  } catch (error) {
    // A caller that aborted wants to know it was the abort, not a network problem.
    if (isAbort(error)) throw error;
    throw new ApiError(
      0,
      'NETWORK_ERROR',
      'Could not reach the server. Check your connection and try again.',
    );
  }
  if (!response.ok) throw await toApiError(response);
  return response;
}

async function toApiError(response: Response): Promise<ApiError> {
  try {
    const body = (await response.json()) as Partial<ApiErrorBody>;
    if (typeof body.code === 'string' && typeof body.message === 'string') {
      return new ApiError(response.status, body.code, body.message, body.issues ?? []);
    }
  } catch {
    // Not our JSON: a proxy or gateway answered instead of the API.
  }
  return new ApiError(
    response.status,
    'HTTP_ERROR',
    `The server could not handle the request (${response.status}). Try again in a moment.`,
  );
}

function postJson(body: unknown, signal?: AbortSignal, method = 'POST'): RequestInit {
  return {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal,
  };
}

export async function getMeta(): Promise<MetaResponse> {
  return (await call('/meta')).json() as Promise<MetaResponse>;
}

export async function createPlan(input: BudgetInput): Promise<BudgetPlan> {
  return (await call('/plans', postJson(input))).json() as Promise<BudgetPlan>;
}

export async function getInsights(
  input: BudgetInput,
  signal?: AbortSignal,
): Promise<InsightsResponse> {
  return (
    await call('/plans/insights', postJson(input, signal))
  ).json() as Promise<InsightsResponse>;
}

export interface ReportFile {
  blob: Blob;
  fileName: string;
}

async function toReportFile(response: Response, format: ReportFormat): Promise<ReportFile> {
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `budget-plan.${format}`;
  return { blob: await response.blob(), fileName };
}

export async function getReport(
  format: ReportFormat,
  input: BudgetInput,
  insights: AdvisorInsights | null,
): Promise<ReportFile> {
  return toReportFile(await call(`/reports/${format}`, postJson({ input, insights })), format);
}

/** The report of a saved version: rendered by the server from what it stored. */
export async function getSavedReport(
  planId: string,
  number: number,
  format: ReportFormat,
): Promise<ReportFile> {
  const response = await call(`/saved-plans/${planId}/versions/${number}/reports/${format}`);
  return toReportFile(response, format);
}

/** Hands a file to the browser's download manager. */
export function saveFile({ blob, fileName }: ReportFile): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.append(link);
  link.click();
  link.remove();
  // Give the browser a moment to start the download before the URL goes away.
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

// --- Accounts ------------------------------------------------------------------
// The session lives in an HttpOnly cookie, which the browser sends by itself.

export async function getSession(): Promise<AccountUser | null> {
  return ((await (await call('/auth/session')).json()) as SessionResponse).user;
}

export async function register(credentials: Credentials): Promise<AccountUser> {
  const response = await call('/auth/register', postJson(credentials));
  return ((await response.json()) as AuthResponse).user;
}

export async function signIn(credentials: Credentials): Promise<AccountUser> {
  const response = await call('/auth/login', postJson(credentials));
  return ((await response.json()) as AuthResponse).user;
}

export async function signOut(): Promise<void> {
  await call('/auth/logout', { method: 'POST' });
}

// --- Saved plans ---------------------------------------------------------------

export async function listSavedPlans(signal?: AbortSignal): Promise<SavedPlanSummary[]> {
  const response = await call('/saved-plans', { signal });
  return ((await response.json()) as SavedPlansResponse).plans;
}

export async function createSavedPlan(body: SavePlanRequest): Promise<SavedPlanSummary> {
  return (await call('/saved-plans', postJson(body))).json() as Promise<SavedPlanSummary>;
}

export async function addPlanVersion(
  planId: string,
  body: SavePlanRequest,
): Promise<SavedPlanSummary> {
  const response = await call(`/saved-plans/${planId}/versions`, postJson(body));
  return response.json() as Promise<SavedPlanSummary>;
}

export async function getSavedPlan(planId: string, signal?: AbortSignal): Promise<SavedPlanDetail> {
  return (await call(`/saved-plans/${planId}`, { signal })).json() as Promise<SavedPlanDetail>;
}

export async function getPlanVersion(
  planId: string,
  number: number,
  signal?: AbortSignal,
): Promise<PlanVersionDetail> {
  const response = await call(`/saved-plans/${planId}/versions/${number}`, { signal });
  return response.json() as Promise<PlanVersionDetail>;
}

export async function attachInsights(
  planId: string,
  number: number,
  insights: InsightsResponse,
): Promise<PlanVersionSummary> {
  const response = await call(
    `/saved-plans/${planId}/versions/${number}/insights`,
    postJson(insights, undefined, 'PUT'),
  );
  return response.json() as Promise<PlanVersionSummary>;
}

export async function deleteSavedPlan(planId: string): Promise<void> {
  await call(`/saved-plans/${planId}`, { method: 'DELETE' });
}
