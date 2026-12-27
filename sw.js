/* NEON VOID · 霓虹虚空 — Service Worker（唯一的附加文件）
   单文件游戏的离线缓存。在线优先检查更新，断网仍可打开经典版。
   [FIX-SW1] 每次发版必须递增 CACHE 版本号：activate 清掉旧缓存，已打开的旧标签页
   下一次请求即换新版本，避免修复后的代码被旧缓存持续顶住（白屏旧案复发通道） */
const CACHE = 'neon-void-v21'; // 经典版入口支持折跃回声。仅管理本游戏的缓存。
const CORE = ['./', './index.html'];

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE)
      .then((c) => c.addAll(CORE.map(path => new Request(path, { cache: 'no-cache' }))).catch(() => {}))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((ks) => Promise.all(ks.filter((k) => /^neon-void-v\d+$/.test(k) && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  if (url.origin !== location.origin || !CORE.some(p => new URL(p, self.registration.scope).pathname === url.pathname)) return;
  const address = url.origin + url.pathname;
  e.respondWith((async () => {
    try {
      const res = await fetch(e.request, { cache: 'no-cache' });
      if (res.ok) {
        const next = res.clone();
        e.waitUntil(caches.open(CACHE).then(c => c.put(address, next)).catch(() => {}));
      }
      return res;
    } catch {
      const c = await caches.open(CACHE);
      return await c.match(address) || await c.match('./') || Response.error();
    }
  })());
});
