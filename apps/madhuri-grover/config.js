// Environment-aware browser fallback.
(() => {
  if (window.CREATOR_BACKEND_WS_URL) return;
  const local = location.hostname === 'localhost' || location.hostname === '127.0.0.1';
  window.CREATOR_BACKEND_WS_URL = local
    ? 'ws://127.0.0.1:8000/ws/audio/madhuri-jain'
    : 'wss://api.parasocials.co/ws/audio/madhuri-jain';
})();
