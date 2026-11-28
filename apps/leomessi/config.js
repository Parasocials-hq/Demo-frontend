// Local configuration fallback. For Vercel, use NEXT_PUBLIC_BACKEND_WS_URL;
// /api/config.js reads it at runtime. For another host, set this URL directly.
window.CREATOR_BACKEND_WS_URL = window.CREATOR_BACKEND_WS_URL || (
  location.hostname === 'localhost' || location.hostname === '127.0.0.1'
    ? 'ws://127.0.0.1:8000/ws/audio/leomessi'
    : 'wss://api.parasocials.co/ws/audio/leomessi'
);
