// One deployment-wide base is enough; the call page appends its creator ID.
// /api/config.js supplies NEXT_PUBLIC_BACKEND_WS_BASE_URL at runtime.
const creatorId = new URLSearchParams(location.search).get('creator') || 'creator-id';
const localBase = location.hostname === 'localhost' || location.hostname === '127.0.0.1'
  ? 'ws://127.0.0.1:8000/ws/audio'
  : 'wss://finished-yorkshire-subscribers-charm.trycloudflare.com/ws/audio';
const backendBase = window.CREATOR_BACKEND_WS_BASE_URL || localBase;
window.CREATOR_BACKEND_WS_URL = window.CREATOR_BACKEND_WS_URL || `${backendBase.replace(/\/$/, '')}/${creatorId}`;
