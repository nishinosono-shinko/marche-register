/* =================================================================
   圏外でもアプリを開けるようにする仕組み（Service Worker）
   -----------------------------------------------------------------
   ・つながるとき           → 最新版を表示し、iPadの中の控えも更新する
   ・つながらない／遅いとき → 3秒待って、iPadの中の控えを表示する
   ・控えるのはアプリの画面だけ。売上データはここでは扱わない
   ================================================================= */
const PREFIX = 'marche-register-';
const CACHE = PREFIX + 'v1';
const PAGE = new URL('./', self.location).href;

async function savePage(res) {
  const cache = await caches.open(CACHE);
  await cache.put(PAGE, res);
}

self.addEventListener('install', e => {
  e.waitUntil((async () => {
    const res = await fetch(new Request(PAGE, { cache: 'reload' }));
    if (!res.ok) throw new Error('page not available');
    await savePage(res);
    await self.skipWaiting();
  })());
});

// 同じアドレスにある別のアプリ（抽選アプリなど）の控えは消さない
self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(k => k.startsWith(PREFIX) && k !== CACHE).map(k => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  if (e.request.mode !== 'navigate') return;

  const fromNetwork = fetch(new Request(PAGE, { cache: 'no-cache' })).then(async res => {
    if (!res.ok) throw new Error('bad response');
    await savePage(res.clone());
    return res;
  });
  // 3秒を過ぎてから届いた場合も、控えの更新は最後まで行う
  e.waitUntil(fromNetwork.catch(() => {}));

  e.respondWith((async () => {
    const tooSlow = new Promise((_, reject) => setTimeout(() => reject(new Error('timeout')), 3000));
    try {
      return await Promise.race([fromNetwork, tooSlow]);
    } catch (err) {
      const hit = await (await caches.open(CACHE)).match(PAGE);
      return hit || fromNetwork; // 控えがないときだけ、ネットの応答を待ち続ける
    }
  })());
});
