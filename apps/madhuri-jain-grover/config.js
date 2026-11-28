// /api/config.js supplies NEXT_PUBLIC_BACKEND_WS_URL from the hosting environment.
// These fallbacks keep the demo usable without exposing secrets in source.
window.CREATOR_BACKEND_WS_URL = window.CREATOR_BACKEND_WS_URL || (
  location.hostname === 'localhost' || location.hostname === '127.0.0.1'
    ? 'ws://127.0.0.1:8000/ws/audio/madhuri-grover'
    : 'wss://finished-yorkshire-subscribers-charm.trycloudflare.com/ws/audio/madhuri-grover'
);
