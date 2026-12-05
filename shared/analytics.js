// Demo analytics: Google Analytics 4 (the team's property G-P44ZKKD1HW, the same
// one parasocials.co uses; filter on site_section = "demo" or the hostname).
// The build script injects this file into the <head> of every demo page, so new
// demos are covered without touching their markup or call.js.
//
// Calls are measured by watching the page's own WebSocket to /ws/audio/<persona>:
// connecting → call_started → first_reply → call_ended (duration, turns, reason).
//
// Privacy: no names, no audio, no transcripts, nothing the caller says.
(function () {
  'use strict';
  const GA_ID = 'G-P44ZKKD1HW';
  const dl = window.dataLayer = window.dataLayer || [];
  function gtag() { dl.push(arguments); }
  window.gtag = window.gtag || gtag;

  const parts = location.pathname.replace(/^\/+|\/+$/g, '').split('/');
  const demo = parts[0] || '(home)';
  const pageType = /conversation/.test(parts[1] || '') ? 'call' : 'profile';

  const g = document.createElement('script');
  g.async = true; g.src = 'https://www.googletagmanager.com/gtag/js?id=' + GA_ID;
  (document.head || document.documentElement).appendChild(g);
  gtag('js', new Date());
  gtag('set', { site_section: 'demo', demo_id: demo, page_type: pageType });
  gtag('config', GA_ID);

  const track = (event, data) => {
    try { gtag('event', event, Object.assign({ demo_id: demo, transport_type: 'beacon' }, data || {})); } catch (_) {}
  };
  window.psTrack = window.psTrack || track;

  // ── profile page: the "Talk now" button ──
  document.addEventListener('submit', e => {
    if (e.target && e.target.id === 'session-form') track('demo_talk_click');
  }, true);

  // ── call page: buttons ──
  let endReason = '';
  document.addEventListener('click', e => {
    const el = e.target.closest && e.target.closest('button, a');
    if (!el) return;
    if (el.matches('.hang-up')) endReason = endReason || 'hang_up';
    else if (el.matches('.back')) endReason = endReason || 'back_button';
    else if (el.id === 'mute-button') track('mute_toggle', { muted: el.getAttribute('aria-pressed') !== 'true' ? 'yes' : 'no' });
  }, true);

  // ── microphone permission ──
  const md = navigator.mediaDevices;
  if (md && md.getUserMedia) {
    const orig = md.getUserMedia.bind(md);
    md.getUserMedia = function (c) {
      return orig(c).then(s => { track('mic_allowed'); return s; },
        err => { track('mic_denied', { error: String(err && err.name || err).slice(0, 60) }); throw err; });
    };
  }

  // ── the call itself, read from the page's WebSocket ──
  const NativeWS = window.WebSocket;
  if (!NativeWS) return;
  let callNo = 0;
  const timeUp = () => { const t = document.querySelector('#timer'); return t && t.textContent.trim() === '0:00' ? 'time_up' : ''; };
  function WrappedWS(url, protocols) {
    const ws = protocols === undefined ? new NativeWS(url) : new NativeWS(url, protocols);
    let path = '';
    try { path = new URL(url, location.href).pathname; } catch (_) {}
    if (!/\/ws\/audio\//.test(path)) return ws;
    const persona = path.split('/ws/audio/')[1] || '';
    const s = { persona, n: ++callNo, created: Date.now(), opened: 0, firstReply: 0, replies: 0, turns: 0, ended: false };
    track('call_connecting', { persona, call_number: s.n });

    const finish = (reason, code) => {
      if (s.ended) return; s.ended = true;
      const now = Date.now();
      track('call_ended', {
        persona, call_number: s.n,
        end_reason: reason,
        close_code: code,
        duration_sec: s.opened ? Math.round((now - s.opened) / 1000) : 0,
        connected: s.opened ? 'yes' : 'no',
        persona_replies: s.replies,
        caller_turns: s.turns,
        first_reply_ms: s.firstReply || undefined,
      });
    };

    ws.addEventListener('open', () => {
      s.opened = Date.now();
      track('call_started', { persona, call_number: s.n, connect_ms: s.opened - s.created });
    });
    ws.addEventListener('message', ev => {
      if (typeof ev.data === 'string') {
        if (ev.data.indexOf('"tts_start"') !== -1) s.replies += 1;
        return;
      }
      if (!s.gotReply && s.opened) {
        s.gotReply = true;
        s.firstReply = Math.max(1, Date.now() - s.opened);
        track('first_reply', { persona, call_number: s.n, first_reply_ms: s.firstReply });
      }
    });
    ws.addEventListener('error', () => track('call_error', { persona, call_number: s.n, connected: s.opened ? 'yes' : 'no' }));
    ws.addEventListener('close', ev => {
      let reason = endReason || timeUp();
      if (!reason) reason = ev.reason === 'idle timeout' ? 'idle_timeout' : ev.code === 1008 ? 'rejected' : s.opened ? 'connection_closed' : 'connect_failed';
      finish(reason, ev.code);
    });
    const send = ws.send.bind(ws);
    ws.send = data => {
      if (typeof data === 'string' && data.indexOf('"speech_start"') !== -1) s.turns += 1;
      return send(data);
    };
    // The 15-minute timer ending, a closed tab, or navigating away mid-call.
    window.addEventListener('pagehide', () => finish(endReason || timeUp() || (s.opened ? 'page_closed' : 'left_before_connect')));
    return ws;
  }
  WrappedWS.prototype = NativeWS.prototype;
  ['CONNECTING', 'OPEN', 'CLOSING', 'CLOSED'].forEach(k => { WrappedWS[k] = NativeWS[k]; });
  window.WebSocket = WrappedWS;
})();
