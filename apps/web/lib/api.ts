export const API_URL =
  process.env.NEXT_PUBLIC_API_URL ?? "http://127.0.0.1:4000";
/** A failed request, carrying any structured details the server attached. */
export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
    public details: { fields?: string[]; medications?: string[] } = {},
  ) {
    super(message);
  }
}
export async function api<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    credentials: "include",
    headers: { "Content-Type": "application/json", ...options.headers },
    signal: options.signal ?? AbortSignal.timeout(150000),
  });
  const body = await response
    .json()
    .catch(() => ({ message: "The server returned an unreadable response." }));
  if (!response.ok)
    throw new ApiError(
      body.message ?? "Could not complete the request",
      response.status,
      { fields: body.fields, medications: body.medications },
    );
  return body as T;
}
export function post<T>(path: string, body: unknown = {}): Promise<T> {
  return api<T>(path, { method: "POST", body: JSON.stringify(body) });
}
export function navigateQuery(params: Record<string, string>) {
  window.history.pushState({}, "", `/?${new URLSearchParams(params)}`);
}
export function formatDate(value: string | null) {
  if (!value) return "First visit";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(new Date(value));
}
