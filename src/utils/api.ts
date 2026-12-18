export interface ApiSuccessEnvelope<T> {
  success: true;
  message: string;
  data: T;
  totalRecords?: number;
}

export interface ApiErrorEnvelope {
  success: false;
  message: string;
  error: string;
}

export type ApiEnvelope<T> = ApiSuccessEnvelope<T> | ApiErrorEnvelope;

export class ApiClientError extends Error {
  status: number;
  userMessage: string;

  constructor(userMessage: string, status = 0) {
    super(userMessage);
    this.name = 'ApiClientError';
    this.status = status;
    this.userMessage = userMessage;
  }
}

/**
 * Safely fetches an internal JSON API endpoint.
 * - Verifies HTTP status before assuming success
 * - Checks Content-Type header to reject HTML / plain-text responses
 * - Parses JSON inside try/catch so raw SyntaxError details never leak to users
 */
export async function apiFetch<T>(
  url: string,
  options?: RequestInit
): Promise<ApiSuccessEnvelope<T>> {
  let response: Response;
  try {
    response = await fetch(url, {
      ...options,
      headers: {
        Accept: 'application/json',
        ...(options?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiClientError(
      'Unable to reach the analytics server. Please check your connection and try again.',
      0
    );
  }

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.toLowerCase().includes('application/json');

  let rawText = '';
  try {
    rawText = await response.text();
  } catch {
    throw new ApiClientError(
      'The server returned an unreadable response. Please try again.',
      response.status
    );
  }

  // Handle HTML error pages or non-JSON responses gracefully without raw parse errors
  if (!isJson) {
    const trimmed = rawText.trimStart().toLowerCase();
    const looksLikeHtml = trimmed.startsWith('<!doctype') || trimmed.startsWith('<html');
    if (looksLikeHtml || response.status >= 400) {
      throw new ApiClientError(
        response.status === 404
          ? 'The requested analytics service endpoint was not found.'
          : response.status >= 500
            ? 'The server encountered an unexpected error while processing your request. Please try again.'
            : 'The server returned an unexpected non-JSON response. Please refresh and try again.',
        response.status
      );
    }
    throw new ApiClientError(
      'The server response format was invalid (expected JSON). Please try again.',
      response.status
    );
  }

  if (!rawText.trim()) {
    throw new ApiClientError(
      'The server returned an empty response. Please try again.',
      response.status
    );
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawText);
  } catch {
    throw new ApiClientError(
      'The server returned malformed data that could not be processed. Please try again.',
      response.status
    );
  }

  if (!parsed || typeof parsed !== 'object') {
    throw new ApiClientError(
      'The server response did not match the expected data structure.',
      response.status
    );
  }

  const envelope = parsed as Partial<ApiEnvelope<T>>;

  if (!response.ok || envelope.success === false) {
    const errPayload = envelope as Partial<ApiErrorEnvelope>;
    const detail =
      typeof errPayload.error === 'string' && errPayload.error.trim()
        ? errPayload.error.trim()
        : typeof errPayload.message === 'string' && errPayload.message.trim()
          ? errPayload.message.trim()
          : `Request failed with status ${response.status}.`;
    throw new ApiClientError(detail, response.status);
  }

  if (envelope.success !== true) {
    throw new ApiClientError(
      'The server returned an unexpected response status. Please try again.',
      response.status
    );
  }

  return envelope as ApiSuccessEnvelope<T>;
}
