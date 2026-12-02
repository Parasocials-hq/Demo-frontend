// Backend audio client ported from the Swaroop frontend. UI is Parasocials-only.
const DEFAULT_CREATOR_ID = 'osho';
const params = new URLSearchParams(location.search);
const creatorId = params.get('creator') || DEFAULT_CREATOR_ID;
const BACKEND_WS_URL = window.CREATOR_BACKEND_WS_URL || '';
// Real = the calm discourse voice; Reel = the fiery reel voice (its own backend route).
let mode = 'real';
let switching = false;
const modeUrl = () => (mode === 'reel' ? BACKEND_WS_URL.replace(/\/osho$/, '/osho-reel') : BACKEND_WS_URL);

// Reel mode: the music swell that rises as he lands his last line.
const music = new Audio('/osho/assets/reel-music.mp3?v=1');
music.preload = 'auto';
window.__reelMusic = music; music.addEventListener('play', () => { window.__reelMusicPlays = (window.__reelMusicPlays || 0) + 1; });
let musicTimer = null, musicFade = null, musicStop = null;
const fadeMusic = (to, ms, then) => {
  clearInterval(musicFade);
  const from = music.volume, steps = Math.max(1, Math.round(ms / 40)); let i = 0;
  musicFade = setInterval(() => { i += 1; music.volume = Math.min(1, Math.max(0, from + (to - from) * (i / steps))); if (i >= steps) { clearInterval(musicFade); then && then(); } }, 40);
};
const stopMusic = (ms = 300) => {
  clearTimeout(musicTimer); clearTimeout(musicStop); musicTimer = musicStop = null;
  if (!music.paused) fadeMusic(0, ms, () => music.pause());
};
const MUSIC_MS = 5200;
const playMusicSwell = () => {
  clearTimeout(musicStop);
  try { music.currentTime = 0; } catch { /* not loaded yet */ }
  music.volume = 0;
  // The mic would hear the music through the speaker and take it for the caller
  // starting to talk; ignore it for the length of the swell. A tap stops it early.
  quietUntil = Math.max(quietUntil, performance.now() + MUSIC_MS + 400);
  music.play().then(() => fadeMusic(0.6, 800)).catch(err => console.warn('reel music blocked:', err && err.name));
  musicStop = setTimeout(() => stopMusic(1200), MUSIC_MS - 1200);
};
// Phones only allow audio after a tap: unlock the music element on the first one.
const unlockMusic = () => { music.muted = true; music.play().then(() => { music.pause(); music.currentTime = 0; music.muted = false; }).catch(() => { music.muted = false; }); };
document.addEventListener('pointerdown', unlockMusic, { once: true });
// Start the swell ~1.3 s before his reply finishes playing, so it peaks as the last word lands.
const scheduleMusicSwell = () => {
  if (mode !== 'reel') return;
  clearTimeout(musicTimer);
  const ctx = outputContext; const left = ctx ? Math.max(0, playhead - ctx.currentTime) : 0;
  musicTimer = setTimeout(playMusicSwell, Math.max(0, left - 1.3) * 1000);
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
    if (event.data instanceof ArrayBuffer) { ttsActive = true; if (!document.body.classList.contains('speaking')) setStatus('Talking', 'connected'); processBinaryChunk(event.data); return; }
    try {
      const message = JSON.parse(event.data);
      if (message.type === 'tts_start') { stopMusic(200); ttsActive = true; ttsSampleRate = message.sample_rate ?? 16000; setStatus('Talking', 'connected'); }
      if (message.type === 'capture_pause') { resumeCaptureAfterPlayback = false; backendCapturePaused = true; syncCapture(); }
      if (message.type === 'capture_resume') { resumeCaptureAfterPlayback = true; resumeAfterPlayback(); }
      if (message.type === 'tts_end') {
        scheduleMusicSwell();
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
  if (mode === 'reel') { music.muted = true; music.play().then(() => { music.pause(); music.muted = false; }).catch(() => { music.muted = false; }); }
  stopMusic(0);
  switching = true;
  mic?.stop(); mic = null;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) ws.close();
  stopPlaybackImmediately();
  backendCapturePaused = false; resumeCaptureAfterPlayback = false; ttsActive = false;
  setTimeout(() => { switching = false; connect(); }, 150);
};
modeButtons.forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
document.querySelector('.video-call')?.addEventListener('click', e => { if (!music.paused && !e.target.closest('button')) { stopMusic(200); quietUntil = 0; } });
backButton.addEventListener('click', endCall);
connect();
