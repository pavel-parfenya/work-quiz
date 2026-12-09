export class ApiError extends Error {
  readonly status: number;

  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function readErrorMessage(payload: unknown, fallback: string): string {
  if (typeof payload === 'object' && payload !== null && 'error' in payload && typeof payload.error === 'string') {
    return payload.error;
  }
  return fallback;
}

export async function parseJsonResponse<T>(response: Response, fallbackMessage = 'Не удалось обработать запрос.'): Promise<T> {
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    if (!response.ok) throw new ApiError(fallbackMessage, response.status);
    throw new ApiError('Сервер вернул некорректный ответ.', response.status);
  }
  if (!response.ok) {
    throw new ApiError(readErrorMessage(payload, fallbackMessage), response.status);
  }
  return payload as T;
}

export async function gameRequest<T>(path = '', data?: unknown, signal?: AbortSignal): Promise<T> {
  const isFormData = data instanceof FormData;
  const options: RequestInit = data === undefined
    ? { signal }
    : {
        method: 'POST',
        headers: isFormData ? undefined : { 'Content-Type': 'application/json' },
        body: isFormData ? data : JSON.stringify(data),
        signal,
      };
  const response = await fetch(`/api/game${path}`, options);
  if (response.status === 423) {
    window.location.replace('/');
  }
  return parseJsonResponse<T>(response);
}

export interface AdminRequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

export async function adminRequest<T>(path: string, { method = 'GET', body, signal }: AdminRequestOptions = {}): Promise<T> {
  const response = await fetch(`/admin/api${path}`, {
    method,
    signal,
    ...(body !== undefined && {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    }),
  });
  return parseJsonResponse<T>(response);
}

export async function questionsRequest(path = '', options?: RequestInit): Promise<Response> {
  const response = await fetch(`/api/questions${path}`, options);
  if (!response.ok) {
    let message = 'Не удалось выполнить запрос.';
    try {
      const body: unknown = await response.json();
      message = readErrorMessage(body, message);
    } catch {
      // Keep default fallback message.
    }
    throw new ApiError(message, response.status);
  }
  return response;
}
