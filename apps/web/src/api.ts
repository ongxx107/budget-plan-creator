import type {
  AdvisorInsights,
  ApiErrorBody,
  BudgetInput,
  BudgetPlan,
  InsightsResponse,
  MetaResponse,
  ReportFormat,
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

function postJson(body: unknown, signal?: AbortSignal): RequestInit {
  return {
    method: 'POST',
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

export async function getReport(
  format: ReportFormat,
  input: BudgetInput,
  insights: AdvisorInsights | null,
): Promise<ReportFile> {
  const response = await call(`/reports/${format}`, postJson({ input, insights }));
  const disposition = response.headers.get('Content-Disposition') ?? '';
  const fileName = /filename="([^"]+)"/.exec(disposition)?.[1] ?? `budget-plan.${format}`;
  return { blob: await response.blob(), fileName };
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
