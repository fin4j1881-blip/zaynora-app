// ZAYNORA PWA Service Worker
// Oturum, SSE ve canlı verilerin her zaman sunucudan taze gelmesi için pasif geçiş
self.addEventListener('install', () => {
    self.skipWaiting();
});

self.addEventListener('activate', (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
    // Canlı API, SSE ve oturum akışını bozmamak için pasif geçiş
});
