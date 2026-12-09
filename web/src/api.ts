export type RegisterAssetRequest = {
  name: string;
  tag: string;
};

type ProblemDetails = {
  errors?: Record<string, string[]>;
};

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly errors: Record<string, string[]>,
  ) {
    super(`The API returned ${status}.`);
    this.name = 'ApiError';
  }
}

function isProblemDetails(value: unknown): value is ProblemDetails {
  return typeof value === 'object' && value !== null && 'errors' in value;
}

export async function registerAsset(asset: RegisterAssetRequest): Promise<void> {
  const response = await fetch('/assets', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(asset),
  });

  if (response.status === 201) {
    return;
  }

  const problem: unknown = await response.json();
  const errors = isProblemDetails(problem) ? problem.errors ?? {} : {};
  throw new ApiError(response.status, errors);
}
