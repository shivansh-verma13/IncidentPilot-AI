export async function probeRelease(fetchRelease, appOrigin) {
  let phase = 'service';
  try {
    const signal = AbortSignal.timeout(8000);
    const get = path => fetchRelease(new Request(new URL(path, appOrigin), {redirect:'manual',signal}));
    const [pageResult,healthResult] = await Promise.allSettled([get('/'),get('/api/showcase')]);
    const health = healthResult.value;
    if (health?.status !== 200) return 'service';
    const status = await health.json();
    if (status?.worker?.reachable !== true) return 'service';
    if (status.worker.database !== true) return 'database';
    phase = 'html';
    const page = pageResult.value;
    if (page?.status !== 200 || !page.headers.get('Content-Type')?.toLowerCase().includes('text/html')) return phase;
    const html = await page.text();
    const src = html.match(/<script\b[^>]*\bsrc=["'](\/assets\/[a-z0-9._-]+\.js)["']/i)?.[1];
    if (!src) return phase;
    phase = 'javascript';
    const asset = await get(src);
    if (asset.status !== 200 || !/javascript|ecmascript/i.test(asset.headers.get('Content-Type') || '')) return phase;
    const reader = asset.body?.getReader();
    if (!reader) return phase;
    try {
      const {value} = await reader.read();
      return value?.byteLength ? 'healthy' : phase;
    } finally {
      await reader.cancel();
    }
  } catch { return phase; }
}
