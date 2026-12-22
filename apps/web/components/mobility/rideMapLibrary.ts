import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';

let library: Promise<typeof import('maplibre-gl')> | undefined;
export async function loadMap() {
  if (!library) {
    const gl = document.createElement('canvas').getContext('webgl2', { antialias: false, stencil: true });
    if (!gl) throw new Error('WebGL2 indisponível.');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
  }
  library ??= Promise.all([
    import('maplibre-gl'), import('pmtiles'), import('maplibre-gl/dist/maplibre-gl.css'),
  ]).then(([lib, { Protocol }]) => {
    // The worker enforces the CSP of its own response. Both the CDN and the
    // browser may cache the old policy for a year even when the HTML is fresh.
    // Bump this key when the worker's allowed origins change.
    lib.setWorkerUrl(workerUrl + (workerUrl.includes('?') ? '&' : '?') + 'v=mapas-1');
    lib.addProtocol('pmtiles', new Protocol().tile);
    return lib;
  }).catch(error => { library = undefined; throw error; });
  return library;
}
