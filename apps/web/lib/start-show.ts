import { CreateShowResponse } from '@magician/contracts';

export const RESTING = 'The magician is resting. Try again in a minute.';
export const UNREACHABLE = 'The magician could not be reached.';

/** The API address. Falls back to the local API in development only. */
export function apiUrl(): string {
  const configured = process.env.NEXT_PUBLIC_API_URL;
  if (configured) return configured;
  return process.env.NODE_ENV === 'development' ? 'http://localhost:4000' : '';
}

interface StartShowOptions {
  fetch?: typeof fetch;
  apiUrl?: string;
}

/** Asks the API for a new show. Every failure becomes an Error whose message a visitor can read. */
export async function startShow(options: StartShowOptions = {}): Promise<CreateShowResponse> {
  const base = (options.apiUrl ?? apiUrl()).replace(/\/+$/, '');
  if (!base) throw new Error(UNREACHABLE);
  const send = options.fetch ?? fetch;

  let response: Response;
  try {
    response = await send(`${base}/shows`, {
      method: 'POST',
      headers: { accept: 'application/json' },
    });
  } catch {
    throw new Error(UNREACHABLE);
  }

  if (response.status === 429) throw new Error(RESTING);
  if (!response.ok) throw new Error(UNREACHABLE);

  const parsed = CreateShowResponse.safeParse(await response.json().catch(() => null));
  if (!parsed.success) throw new Error(UNREACHABLE);
  return parsed.data;
}
