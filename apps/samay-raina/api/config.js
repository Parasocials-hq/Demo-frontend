if (typeof module !== 'undefined' && module.exports) {
  module.exports = (request, response) => {
    response.setHeader('Content-Type', 'application/javascript; charset=utf-8');
    response.setHeader('Cache-Control', 'no-store');
    response.status(200).send(`window.CREATOR_BACKEND_WS_BASE_URL = ${JSON.stringify(process.env.NEXT_PUBLIC_BACKEND_WS_BASE_URL || '')};`);
  };
} else {
  window.CREATOR_BACKEND_WS_BASE_URL = window.CREATOR_BACKEND_WS_BASE_URL || '';
}
