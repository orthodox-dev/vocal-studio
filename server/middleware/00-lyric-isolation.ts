/**
 * iPhone Safari ignores COEP: credentialless, so whisper's wasm threads never
 * start on a deployed phone. require-corp turns isolation on. The Grok
 * extensions script has no CORS header, so it is served from this origin
 * instead of being blocked.
 */
const EXTENSIONS = "https://grok.com/grok-app-builder/extensions.js";
const LOCAL_EXTENSIONS = "/grok-extensions.js";

interface IsolationEvent {
  url: URL;
}

export default async function lyricIsolation(
  event: IsolationEvent,
  next: () => unknown | Promise<unknown>,
): Promise<unknown> {
  if (event.url.pathname === LOCAL_EXTENSIONS) {
    const upstream = await fetch(EXTENSIONS);
    if (!upstream.ok) return new Response("extensions unavailable", { status: 502 });
    return new Response(upstream.body, {
      headers: {
        "content-type": "application/javascript; charset=utf-8",
        "cache-control": "public, max-age=3600",
        "cross-origin-resource-policy": "same-origin",
        "cross-origin-opener-policy": "same-origin",
        "cross-origin-embedder-policy": "require-corp",
      },
    });
  }

  const result = await next();
  if (!(result instanceof Response)) return result;

  const headers = new Headers(result.headers);
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  headers.set("Cross-Origin-Embedder-Policy", "require-corp");
  const type = headers.get("content-type") ?? "";
  if (!type.includes("text/html")) {
    return new Response(result.body, { status: result.status, statusText: result.statusText, headers });
  }

  const html = await result.text();
  headers.delete("content-length");
  return new Response(html.replaceAll(EXTENSIONS, LOCAL_EXTENSIONS), {
    status: result.status,
    statusText: result.statusText,
    headers,
  });
}
