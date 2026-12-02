// Backend audio client ported from the Swaroop frontend. UI is Parasocials-only.
const DEFAULT_CREATOR_ID = 'osho';
const params = new URLSearchParams(location.search);
const creatorId = params.get('creator') || DEFAULT_CREATOR_ID;
const BACKEND_WS_URL = window.CREATOR_BACKEND_WS_URL || '';
// Real = the calm discourse voice; Reel = the fiery reel voice (its own backend route).
let mode = 'real';
let switching = false;
const modeUrl = () => (mode === 'reel' ? BACKEND_WS_URL.replace(/\/osho$/, '/osho-reel') : BACKEND_WS_URL);

// Reel mode: music under every reply. It comes in after his first two or three
// words, sits under his voice, swells as he lands the last line, then rings out.
// Plays through the same Web Audio output as his voice (an <audio> element put
// phones into media mode and turned the microphone down).
const MUSIC_DELAY = 1.0;     // seconds after his reply starts (about two or three words)
const MUSIC_UNDER = 0.28;    // level under his voice
const MUSIC_PEAK = 0.6;      // level of the swell after his last word
const MUSIC_TAIL = 2.2;      // seconds it rings out after he finishes
let musicBytes = null, musicBuf = null, musicBufCtx = null, musicSrc = null, musicGain = null, musicCtx = null;
let musicArmed = false;      // the next audio chunk starts a new reply
let pendingFinish = false;   // the reply ended before its music had started
let musicStartAt = 0;
fetch('/osho/assets/reel-music.mp3?v=2').then(r => r.arrayBuffer()).then(b => { musicBytes = b; }).catch(() => {});
const musicBuffer = async ctx => {
  if (musicBuf && musicBufCtx === ctx) return musicBuf;
  if (!musicBytes) return null;
  musicBuf = await ctx.decodeAudioData(musicBytes.slice(0)); musicBufCtx = ctx;
  return musicBuf;
};
const musicPlaying = () => !!musicSrc;
const stopMusic = (ms = 300) => {
  if (!musicSrc || !musicCtx || musicCtx.state === 'closed') { musicSrc = null; return; }
  const t = musicCtx.currentTime;
  try {
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(musicGain.gain.value, t);
    musicGain.gain.linearRampToValueAtTime(0, t + ms / 1000);
    musicSrc.stop(t + ms / 1000 + 0.02);
  } catch { /* already stopped */ }
  musicSrc = null;
};
// Called with the time his reply's first audio is scheduled to play.
const startReplyMusic = async replyStart => {
  if (mode !== 'reel') return;
  const ctx = outputContext;
  if (!ctx || ctx.state === 'closed') return;
  const buf = await musicBuffer(ctx);
  if (!buf || ctx !== outputContext) return;
  stopMusic(0);
  const start = Math.max(ctx.currentTime + 0.05, replyStart + MUSIC_DELAY);
  musicGain = ctx.createGain();
  musicGain.gain.value = 0;   // a gain is 1 until its first automation event; start silent
  musicGain.gain.setValueAtTime(0, ctx.currentTime);
  musicGain.gain.setValueAtTime(0, start);
  musicGain.gain.linearRampToValueAtTime(MUSIC_UNDER, start + 0.6);
  musicStartAt = start;
  musicGain.connect(ctx.destination);
  const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(musicGain);
  src.onended = () => { if (musicSrc === src) musicSrc = null; };
  src.start(start); src.stop(start + 60);   // safety cap
  musicSrc = src; musicCtx = ctx;
  window.__reelMusicPlays = (window.__reelMusicPlays || 0) + 1;
  window.__musicState = () => ({ now: +ctx.currentTime.toFixed(2), start: +start.toFixed(2), gain: +musicGain.gain.value.toFixed(2), playing: musicSrc === src });
  if (pendingFinish) { pendingFinish = false; finishReplyMusic(); }
};
// His reply has been fully received: swell as the last word lands, then ring out.
const finishReplyMusic = () => {
  if (mode !== 'reel') return;
  if (!musicSrc || !musicCtx || musicCtx.state === 'closed') { pendingFinish = true; return; }
  const ctx = musicCtx, g = musicGain.gain, now = ctx.currentTime;
  const end = Math.max(now + 0.1, playhead);
  const begun = now >= musicStartAt;
  g.cancelScheduledValues(now);
  g.setValueAtTime(begun ? g.value : 0, now);
  if (!begun) {               // music has not come in yet: keep its fade-in, then sit under the voice
    g.setValueAtTime(0, musicStartAt);
    g.linearRampToValueAtTime(MUSIC_UNDER, Math.min(musicStartAt + 0.6, Math.max(musicStartAt + 0.05, end - 0.6)));
  }
  g.linearRampToValueAtTime(MUSIC_UNDER, Math.max(now + 0.05, musicStartAt + 0.05, end - 0.6));
  g.linearRampToValueAtTime(MUSIC_PEAK, end + 0.3);
  g.setValueAtTime(MUSIC_PEAK, end + 0.8);
  g.linearRampToValueAtTime(0, end + MUSIC_TAIL);
  try { musicSrc.stop(end + MUSIC_TAIL + 0.05); } catch { /* already stopped */ }
  // The mic would hear the ring-out through the speaker; ignore it until it ends. A tap stops it early.
  quietUntil = Math.max(quietUntil, performance.now() + (end + MUSIC_TAIL - now) * 1000 + 300);
};

const timer = document.querySelector('#timer');
const status = document.querySelector('#connection-status');
const muteButton = document.querySelector('#mute-button');
const leaveButton = document.querySelector('.hang-up');
const backButton = document.querySelector('.back');

let remaining = 15 * 60;
let timerHandle;
let ws;
let mic;
let outputContext;
let outputGain;
let playhead = 0;
let sourceNodes = [];
let sourceEndPromises = [];
let ttsActive = false;
let ttsSampleRate = 16000;
let backendCapturePaused = false;
let resumeCaptureAfterPlayback = false;
let manuallyMuted = false;
let quietUntil = 0;
let lastBufferStart = 0;

const callerName = (document.querySelector('.call-center h1') || {}).textContent || '';
const setStatus = (text, state = 'connecting') => {
  const talking = text === 'Talking';
  status.textContent = talking && callerName ? `${callerName.split(' ')[0]} is talking` : text;
  status.dataset.state = state;
  document.body.classList.toggle('speaking', talking);
};
const drawTimer = () => { const minutes = Math.floor(remaining / 60); const seconds = remaining % 60; timer.textContent = `${minutes}:${String(seconds).padStart(2, '0')}`; timer.dateTime = `PT${minutes}M${seconds}S`; };

const getAudioContext = () => {
  if (!outputContext || outputContext.state === 'closed') {
    const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
    outputContext = new AudioContextCtor();
    outputGain = outputContext.createGain();
    outputGain.gain.value = 1;
    outputGain.connect(outputContext.destination);
    playhead = outputContext.currentTime;
    sourceEndPromises = [];
  }
  return outputContext;
};

const scheduleBuffer = buffer => {
  const context = getAudioContext();
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(outputGain);
  const ended = new Promise(resolve => { source.onended = () => { sourceNodes = sourceNodes.filter(node => node !== source); resolve(); }; });
  sourceEndPromises.push(ended);
  sourceNodes.push(source);
  // When the queue has run dry (start of a reply, or the network fell
  // behind), hold a small cushion so phone-network jitter doesn't break the voice.
  if (playhead < context.currentTime + 0.005) playhead = context.currentTime + 0.2;
  lastBufferStart = playhead;
  source.start(playhead);
  playhead += buffer.duration;
};

const stopPlaybackImmediately = () => {
  sourceNodes.forEach(node => { try { node.stop(0); } catch { /* already stopped */ } });
  sourceNodes = [];
  sourceEndPromises = [];
  if (outputContext && outputContext.state !== 'closed') outputContext.close();
  outputContext = null;
  playhead = 0;
};

const processBinaryChunk = arrayBuffer => {
  const int16 = new Int16Array(arrayBuffer);
  const float32 = new Float32Array(int16.length);
  for (let i = 0; i < int16.length; i += 1) float32[i] = int16[i] / 32768;
  const context = getAudioContext();
  const buffer = context.createBuffer(1, float32.length, ttsSampleRate);
  buffer.copyToChannel(float32, 0, 0);
  scheduleBuffer(buffer);
};

const syncCapture = () => {
  if (!mic) return;
  if (backendCapturePaused || manuallyMuted) mic.pause(manuallyMuted);
  else mic.resume();
};

const resumeAfterPlayback = () => {
  const pending = [...sourceEndPromises];
  const resume = () => { resumeCaptureAfterPlayback = false; backendCapturePaused = false; syncCapture(); };
  if (pending.length) Promise.all(pending).then(resume); else resume();
};

const startStreamingMic = async socket => {
  // voiceIsolation: the phone's voice-focus mode where offered (ignored elsewhere).
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, voiceIsolation: true } });
  const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
  const context = new AudioContextCtor({ sampleRate: 48000 });
  if (context.state === 'suspended') await context.resume();
  const source = context.createMediaStreamSource(stream);
  const workletSource = `class MicCaptureProcessor extends AudioWorkletProcessor { process(inputs, outputs) { const input = inputs[0]?.[0]; if (input) { const samples = input.slice(); this.port.postMessage(samples, [samples.buffer]); } for (const output of outputs) for (const channel of output) channel.fill(0); return true; } } registerProcessor('mic-capture-processor', MicCaptureProcessor);`;
  const workletUrl = URL.createObjectURL(new Blob([workletSource], { type: 'application/javascript' }));
  await context.audioWorklet.addModule(workletUrl);
  URL.revokeObjectURL(workletUrl);
  const processor = new AudioWorkletNode(context, 'mic-capture-processor', { numberOfInputs: 1, numberOfOutputs: 1, channelCount: 1, channelCountMode: 'explicit', channelInterpretation: 'speakers' });
  // Cut traffic, fan and AC rumble below the voice.
  if (context.createBiquadFilter) {
    const highpass = context.createBiquadFilter();
    highpass.type = 'highpass'; highpass.frequency.value = 90; highpass.Q.value = 0.7;
    source.connect(highpass); highpass.connect(processor);
  } else source.connect(processor);
  processor.connect(context.destination);

  let isSpeaking = false;
  let lastSpeechTs = 0;
  let loudSince = 0;
  const levels = [];
  let noiseFloor = 0;
  let sinceFloor = 0;
  let streamStartTime = performance.now();
  let paused = false;
  let sampleBuffer = new Float32Array(0);
  const FRAME_SIZE = 320;
  const energyThreshold = 0.01;
  const silenceMs = 600;

  processor.port.onmessage = event => {
    if (socket.readyState !== WebSocket.OPEN || paused) return;
    const input = event.data;
    const ratio = context.sampleRate / 16000;
    const downsampled = new Float32Array(Math.floor(input.length / ratio));
    for (let i = 0; i < downsampled.length; i += 1) downsampled[i] = input[Math.floor(i * ratio)];
    let energySum = 0;
    for (let i = 0; i < downsampled.length; i += 1) energySum += downsampled[i] * downsampled[i];
    const rms = Math.sqrt(energySum / Math.max(1, downsampled.length));
    // The room's noise floor, re-read continuously from the last ~3 s (it
    // was measured once, in the first half second, so a crowd that arrived
    // later counted as speech and kept cutting the persona off).
    levels.push(rms); if (levels.length > 1200) levels.shift();
    if (++sinceFloor >= 150) { sinceFloor = 0; const sorted = levels.slice().sort((a, b) => a - b); noiseFloor = sorted[Math.floor(sorted.length * 0.2)]; }
    const threshold = noiseFloor ? Math.max(energyThreshold, noiseFloor * 3) : energyThreshold;
    const now = performance.now();
    // Speech has to last 120 ms (a tap or click is shorter), and the moment
    // right after a tap on the call buttons never counts: the finger's thump
    // lands next to the mic just before Mute registers.
    if (rms >= threshold) {
      lastSpeechTs = now;
      if (!loudSince) loudSince = now;
      if (!isSpeaking && now - loudSince >= 120 && now > quietUntil) { isSpeaking = true; stopMusic(250); socket.send(JSON.stringify({ type: 'speech_start' })); }
    } else {
      if (now - lastSpeechTs > 80) loudSince = 0;
      if (isSpeaking && now - lastSpeechTs >= silenceMs) { isSpeaking = false; socket.send(JSON.stringify({ type: 'speech_end' })); }
    }
    const merged = new Float32Array(sampleBuffer.length + downsampled.length);
    merged.set(sampleBuffer); merged.set(downsampled, sampleBuffer.length); sampleBuffer = merged;
    let offset = 0;
    while (sampleBuffer.length - offset >= FRAME_SIZE) {
      const pcm16 = new Int16Array(FRAME_SIZE);
      for (let i = 0; i < FRAME_SIZE; i += 1) { const s = Math.max(-1, Math.min(1, sampleBuffer[offset + i])); pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff; }
      socket.send(pcm16.buffer); offset += FRAME_SIZE;
    }
    sampleBuffer = sampleBuffer.slice(offset);
  };
  return {
    pause: (manual = false) => { if (!paused) { if (manual && isSpeaking && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'speech_end' })); paused = true; sampleBuffer = new Float32Array(0); isSpeaking = false; } },
    resume: () => { if (paused) { paused = false; sampleBuffer = new Float32Array(0); streamStartTime = performance.now(); lastSpeechTs = 0; } },
    stop: () => { if (isSpeaking && socket.readyState === WebSocket.OPEN) socket.send(JSON.stringify({ type: 'speech_end' })); processor.port.close(); processor.disconnect(); source.disconnect(); stream.getTracks().forEach(track => track.stop()); context.close(); },
  };
};

const connect = () => {
  if (!BACKEND_WS_URL) { setStatus('Backend URL not configured', 'error'); return; }
  setStatus('Connecting…');
  ws = new WebSocket(modeUrl());
  ws.binaryType = 'arraybuffer';
  ws.onopen = async () => {
    ttsActive = false;
    try { mic = await startStreamingMic(ws); syncCapture(); setStatus('Connected', 'connected'); }
    catch { setStatus('Microphone unavailable', 'error'); }
  };
  ws.onmessage = event => {
    if (event.data instanceof ArrayBuffer) { if (!ttsActive) musicArmed = true; ttsActive = true; if (!document.body.classList.contains('speaking')) setStatus('Talking', 'connected'); processBinaryChunk(event.data); if (musicArmed) { musicArmed = false; startReplyMusic(lastBufferStart); } return; }
    try {
      const message = JSON.parse(event.data);
      if (message.type === 'tts_start') { stopMusic(200); musicArmed = true; pendingFinish = false; ttsActive = true; ttsSampleRate = message.sample_rate ?? 16000; setStatus('Talking', 'connected'); }
      if (message.type === 'capture_pause') { resumeCaptureAfterPlayback = false; backendCapturePaused = true; syncCapture(); }
      if (message.type === 'capture_resume') { resumeCaptureAfterPlayback = true; resumeAfterPlayback(); }
      if (message.type === 'tts_end') {
        finishReplyMusic();
        const pending = [...sourceEndPromises];
        const finish = () => { ttsActive = false; setStatus('Listening', 'connected'); if (resumeCaptureAfterPlayback) resumeAfterPlayback(); };
        if (pending.length) Promise.all(pending).then(finish); else finish();
      }
      if (message.type === 'tts_stop') { stopMusic(150); stopPlaybackImmediately(); ttsActive = false; setStatus('Listening', 'connected'); }
    } catch { /* Ignore unknown control messages. */ }
  };
  ws.onerror = () => setStatus('Connection failed', 'error');
  ws.onclose = () => { if (remaining && !switching) setStatus('Disconnected', 'error'); };
};

const endCall = () => {
  clearInterval(timerHandle);
  mic?.stop(); mic = null;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) ws.close();
  stopMusic(0);
  stopPlaybackImmediately();
  location.href = '/osho/';
};

drawTimer();
timerHandle = setInterval(() => { remaining = Math.max(0, remaining - 1); drawTimer(); if (!remaining) endCall(); }, 1000);
// Touching the screen near the mic makes a thump just before the click lands.
document.querySelector('.call-controls')?.addEventListener('pointerdown', () => { quietUntil = performance.now() + 800; }, true);
muteButton.addEventListener('click', () => { manuallyMuted = !manuallyMuted; syncCapture(); muteButton.setAttribute('aria-pressed', String(manuallyMuted)); muteButton.setAttribute('aria-label', manuallyMuted ? 'Unmute microphone' : 'Mute microphone'); });
leaveButton.addEventListener('click', endCall);
const modeButtons = [...document.querySelectorAll('.mode-toggle button')];
const setMode = next => {
  if (next === mode) return;
  mode = next;
  modeButtons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === mode)));
  // unlock audio playback on this tap (phones only allow it from a gesture)
  stopMusic(0);
  switching = true;
  mic?.stop(); mic = null;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) ws.close();
  stopPlaybackImmediately();
  backendCapturePaused = false; resumeCaptureAfterPlayback = false; ttsActive = false;
  setTimeout(() => { switching = false; connect(); }, 150);
};
modeButtons.forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelector('.video-call')?.addEventListener('click', e => { if (musicPlaying() && !e.target.closest('button')) { stopMusic(200); quietUntil = 0; } });
backButton.addEventListener('click', endCall);
connect();
