// Environment-aware browser fallback.
// Vercel/local /api/config.js sets CREATOR_BACKEND_WS_URL first when available.
// On localhost, use the backend started on this machine.
(() => {
  if (window.CREATOR_BACKEND_WS_URL) return;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  window.CREATOR_BACKEND_WS_URL = local
    ? 'ws://127.0.0.1:8000/ws/audio/leomessi'
    : 'wss://api.parasocials.co/ws/audio/leomessi';
})();
