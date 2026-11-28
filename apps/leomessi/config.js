// One deployment-wide base is enough; this app appends its creator ID.
const backendBase = window.CREATOR_BACKEND_WS_BASE_URL || (
  location.hostname === 'localhost' || location.hostname === '127.0.0.1'
    ? 'ws://127.0.0.1:8000/ws/audio'
    : 'wss://finished-yorkshire-subscribers-charm.trycloudflare.com/ws/audio'
);
window.CREATOR_BACKEND_WS_URL = window.CREATOR_BACKEND_WS_URL || `${backendBase.replace(/\/$/, '')}/leomessi`;
