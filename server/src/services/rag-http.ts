// All service URLs are built from trusted server configuration or fixed API hosts.
// Never follow redirects with credentials attached.
export class ServiceHttpError extends Error {
  constructor(readonly status: number) {
    super("External service returned HTTP " + status);
  }
}

export async function requestJson(
  url: string,
  options: RequestInit,
  signal: AbortSignal,
  maxBytes = 2 * 1024 * 1024,
): Promise<unknown> {
  const response = await fetch(url, {
    ...options, redirect: "error", signal: AbortSignal.any([signal, AbortSignal.timeout(15_000)]),
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw new ServiceHttpError(response.status);
  }
  const reader = response.body?.getReader();
  if (!reader) throw Error("Missing service response");
  const parts: Uint8Array[] = [];
  let size = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > maxBytes) throw Error("Service response exceeded size limit");
      parts.push(value);
    }
    return JSON.parse(Buffer.concat(parts).toString("utf8"));
  } finally {
    await reader.cancel().catch(() => {});
  }
}
