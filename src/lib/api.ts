import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'hg_token';
const URL_KEY = 'hg_server_url';

/** 10.0.2.2 is the Android emulator's alias for the host machine. */
export const DEFAULT_SERVER_URL = process.env.EXPO_PUBLIC_API_URL ?? 'http://10.0.2.2:8080';

let serverUrl = DEFAULT_SERVER_URL;
let token: string | null = null;

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

export async function loadSession() {
  serverUrl = (await SecureStore.getItemAsync(URL_KEY)) ?? DEFAULT_SERVER_URL;
  token = await SecureStore.getItemAsync(TOKEN_KEY);
  return { serverUrl, token };
}

export async function setServerUrl(url: string) {
  serverUrl = url.trim().replace(/\/+$/, '');
  await SecureStore.setItemAsync(URL_KEY, serverUrl);
}

export async function setToken(value: string | null) {
  token = value;
  if (value) {
    await SecureStore.setItemAsync(TOKEN_KEY, value);
  } else {
    await SecureStore.deleteItemAsync(TOKEN_KEY);
  }
}

export async function api<T>(
  path: string,
  options: { method?: string; body?: unknown; timeoutMs?: number } = {},
): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? 30_000);

  let response: Response;
  try {
    response = await fetch(`${serverUrl}/api${path}`, {
      method: options.method ?? 'GET',
      headers: {
        Accept: 'application/json',
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: options.body ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    });
  } catch {
    throw new ApiError(
      controller.signal.aborted
        ? 'The server took too long to respond.'
        : `Can't reach the server at ${serverUrl}.`,
      0,
    );
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const data = await response.json().catch(() => null);

  if (!response.ok) {
    const firstFieldError = data?.errors ? (Object.values(data.errors)[0] as string[])[0] : null;
    throw new ApiError(
      firstFieldError ?? data?.message ?? `Request failed (${response.status}).`,
      response.status,
    );
  }

  return data as T;
}
