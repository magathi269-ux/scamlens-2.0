import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { createHash } from 'node:crypto';

// Production only: cache the application shell, never messages or API responses.
function offlineShell() {
  return {
    name: 'offline-shell',
    enforce: 'post',
    apply: 'build',
    generateBundle(_options, bundle) {
      const files = ['/', '/index.html', ...Object.keys(bundle).filter((p) => p !== 'sw.js' && !p.endsWith('.map')).map((p) => '/' + p)];
      const revision = createHash('sha256').update(files.sort().join('|')).digest('hex').slice(0, 12);
      this.emitFile({
        type: 'asset', fileName: 'sw.js',
        source: `const CACHE = 'scamlens-shell-${revision}';
const FILES = ${JSON.stringify([...new Set(files)])};
self.addEventListener('install', e => e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES)).then(() => self.skipWaiting())));
self.addEventListener('activate', e => e.waitUntil(caches.keys().then(keys => Promise.all(keys.filter(k => k.startsWith('scamlens-shell-') && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener('fetch', e => {
  const u = new URL(e.request.url);
  if (e.request.method !== 'GET' || u.origin !== self.location.origin || u.pathname.startsWith('/api/') || u.pathname.startsWith('/docs') || u.pathname === '/openapi.json') return;
  if (e.request.mode === 'navigate') { e.respondWith(fetch(e.request).catch(() => caches.match('/index.html'))); return; }
  if (FILES.includes(u.pathname)) e.respondWith(caches.match(u.pathname).then(r => r || fetch(e.request)));
});`
      });
    },
  };
}

export default defineConfig({
  plugins: [react(), offlineShell()],
  server: { proxy: { '/api': 'http://127.0.0.1:8000' }, fs: { allow: ['..'] } },
  preview: { proxy: { '/api': 'http://127.0.0.1:8000' } },
});
