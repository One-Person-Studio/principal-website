// Cloudflare's Workers static-assets binding doesn't honor HTTP Range
// requests, which silently breaks <video> seeking: the browser can't
// jump into hero.mp4 until it has downloaded the whole file once. This
// worker sits in front of the assets and adds Range support back in,
// only for /video/*, leaving every other request untouched.
export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method !== "GET" || !url.pathname.startsWith("/video/")) {
      return env.ASSETS.fetch(request);
    }

    const full = await env.ASSETS.fetch(new Request(url, { method: "GET" }));
    if (!full.ok) return full;

    const buffer = await full.arrayBuffer();
    const size = buffer.byteLength;

    const headers = new Headers(full.headers);
    headers.set("Accept-Ranges", "bytes");
    // Marked private so Cloudflare's edge cache (keyed by URL, not Range)
    // never mixes up byte ranges between viewers; the browser's own cache
    // still keeps the file local after the first full load.
    headers.set("Cache-Control", "private, max-age=86400");

    const range = request.headers.get("Range");
    if (!range) {
      headers.set("Content-Length", String(size));
      return new Response(buffer, { status: 200, headers });
    }

    const match = /bytes=(\d*)-(\d*)/.exec(range);
    const start = match && match[1] ? parseInt(match[1], 10) : 0;
    let end = match && match[2] ? parseInt(match[2], 10) : size - 1;
    end = Math.min(end, size - 1);

    if (Number.isNaN(start) || start > end || start >= size) {
      headers.set("Content-Range", `bytes */${size}`);
      return new Response(null, { status: 416, headers });
    }

    headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
    headers.set("Content-Length", String(end - start + 1));
    return new Response(buffer.slice(start, end + 1), { status: 206, headers });
  },
};
