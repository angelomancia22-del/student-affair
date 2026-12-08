let inMemoryToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryToken = token;
}

export function getAuthToken(): string | null {
  return inMemoryToken;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {},
): Promise<T> {
  const headers = new Headers(options.headers);
  if (!headers.has('Content-Type') && options.body) {
    headers.set('Content-Type', 'application/json');
  }
  if (inMemoryToken) {
    headers.set('Authorization', `Bearer ${inMemoryToken}`);
  }

  const res = await fetch(path, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg =
      typeof data?.error === 'string'
        ? data.error
        : `Request failed with status ${res.status}`;
    throw new Error(msg);
  }
  return data as T;
}

export function subscribeToStream(
  onUpdate: (topic: string) => void,
  onUnauthorized?: () => void,
): () => void {
  const controller = new AbortController();
  let stopped = false;

  async function connect() {
    while (!stopped && inMemoryToken) {
      try {
        const res = await fetch('/api/stream', {
          headers: { Authorization: `Bearer ${inMemoryToken}` },
          signal: controller.signal,
        });

        if (res.status === 401 || res.status === 403) {
          onUnauthorized?.();
          return;
        }

        if (!res.ok || !res.body) {
          await new Promise((r) => setTimeout(r, 3000));
          continue;
        }

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = '';

        while (!stopped) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const blocks = buffer.split('\n\n');
          buffer = blocks.pop() || '';
          for (const block of blocks) {
            const dataLine = block
              .split('\n')
              .find((line) => line.startsWith('data: '));
            if (dataLine) {
              try {
                const parsed = JSON.parse(dataLine.slice(6));
                if (typeof parsed.topic === 'string') {
                  onUpdate(parsed.topic);
                }
              } catch {
                // ignore malformed keepalive
              }
            }
          }
        }
      } catch {
        if (stopped) return;
      }
      await new Promise((r) => setTimeout(r, 3000));
    }
  }

  void connect();

  return () => {
    stopped = true;
    controller.abort();
  };
}
