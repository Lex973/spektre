export type User = { id: number; name: string; email: string };
export type Session = { user: User | null; csrf: string };

export class ApiError extends Error {
  constructor(public status: number, message: string, public fields?: Record<string, string[]>) {
    super(message);
  }
}

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  headers.set("Accept", "application/json");
  const response = await fetch(`/api${path}`, { ...init, headers, cache: "no-store" });
  if (response.status === 204) return undefined as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(response.status, data?.message ?? "Сервис временно недоступен.", data?.errors);
  }
  return data as T;
}

export async function mutate<T>(path: string, payload: unknown = {}, method = "POST"): Promise<T> {
  const { csrf } = await api<Session>("/session");
  return api<T>(path, {
    method,
    headers: { "Content-Type": "application/json", "X-CSRF-TOKEN": csrf },
    body: JSON.stringify(payload),
  });
}

export function errorMessage(error: unknown) {
  if (error instanceof ApiError) {
    return Object.values(error.fields ?? {})[0]?.[0] ?? error.message;
  }
  return "Не удалось связаться с сервером. Попробуйте ещё раз.";
}
