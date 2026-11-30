const payloads = new Map<string, unknown>();
const pending = new Map<string, Promise<unknown>>();

export function cachedJsonPayload<T>(url: string): T | undefined {
  return payloads.get(url) as T | undefined;
}

export function loadJsonPayload<T>(url: string): Promise<T> {
  if (payloads.has(url)) return Promise.resolve(payloads.get(url) as T);
  const existing = pending.get(url);
  if (existing) return existing as Promise<T>;

  const request = fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error(`Failed to load ${url}`);
      return response.json() as Promise<T>;
    })
    .then((data) => {
      payloads.set(url, data);
      return data;
    })
    .finally(() => pending.delete(url));
  pending.set(url, request);
  return request;
}
