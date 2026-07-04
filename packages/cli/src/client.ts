/** Thin HTTP client over the platform API. SPEC §5.2. */
export class ApiClient {
  constructor(private baseUrl: string) {}

  private url(path: string): string {
    return `${this.baseUrl.replace(/\/$/, "")}/api/v1${path}`;
  }

  async get<T = unknown>(path: string): Promise<T> {
    const res = await fetch(this.url(path));
    return this.asResponse<T>(res);
  }

  async post<T = unknown>(path: string, body?: unknown): Promise<T> {
    const res = await fetch(this.url(path), {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: body !== undefined ? JSON.stringify(body) : "{}",
    });
    return this.asResponse<T>(res);
  }

  private async asResponse<T>(res: Response): Promise<T> {
    const text = await res.text();
    let body: unknown = undefined;
    if (text) {
      try {
        body = JSON.parse(text);
      } catch {
        body = text;
      }
    }
    if (!res.ok) {
      const err = new Error(`HTTP ${res.status}: ${typeof body === "string" ? body : JSON.stringify(body)}`) as Error & { statusCode: number; body: unknown };
      err.statusCode = res.status;
      err.body = body;
      throw err;
    }
    return body as T;
  }
}

export function apiClient(): ApiClient {
  const base = process.env.AI_VERIFY_API_URL ?? "http://localhost:3001";
  return new ApiClient(base);
}
