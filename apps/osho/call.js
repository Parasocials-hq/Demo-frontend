// Backend audio client ported from the Swaroop frontend. UI is Parasocials-only.
const DEFAULT_CREATOR_ID = 'osho';
const params = new URLSearchParams(location.search);
const creatorId = params.get('creator') || DEFAULT_CREATOR_ID;
const BACKEND_WS_URL = window.CREATOR_BACKEND_WS_URL || '';
// Real = the calm discourse voice; Reel = the fiery reel voice (its own backend route).
let mode = 'real';
let switching = false;
const modeUrl = () => (mode === 'reel' ? BACKEND_WS_URL.replace(/\/osho$/, '/osho-reel') : BACKEND_WS_URL);

// Reel mode: the music plays the whole time, looping, through the SAME audio
// output as his voice. A second audio context gets muted on phones once the
// mic is open (Samsung Internet / Android call audio), so the music went silent
// there. Interrupting him now stops only his voice, never this output, so the
// music keeps going. Its level follows the conversation: normal while nobody
// talks, lower under his voice, lowest the moment the caller starts speaking.
const MUSIC_LEVEL = { idle: 0.4, talk: 0.28, user: 0.07 };
let musicCtx = null, musicGain = null, musicSrc = null, musicBytes = null, musicLevelNow = 'idle';
let callerTalking = false;
let musicStarting = false;
fetch('/osho/assets/reel-music.mp3?v=3').then(r => r.arrayBuffer()).then(b => { musicBytes = b; if (mode === 'reel') startMusic(); }).catch(() => {});
const musicPlaying = () => !!musicSrc;
const musicLevel = which => {
  musicLevelNow = which;
  if (!musicGain || !musicCtx) return;
  const t = musicCtx.currentTime, g = musicGain.gain;
  g.cancelScheduledValues(t);
  g.setValueAtTime(g.value, t);
  g.linearRampToValueAtTime(MUSIC_LEVEL[which], t + (which === 'user' ? 0.15 : 0.6));   // duck fast, come back gently
};
const startMusic = async () => {
  if (mode !== 'reel' || musicSrc || musicStarting || !musicBytes) return;
  musicStarting = true;
  try {
  musicCtx = getAudioContext();
  if (musicCtx.state === 'suspended') { try { await musicCtx.resume(); } catch { /* needs a tap */ } }
  const buf = await musicCtx.decodeAudioData(musicBytes.slice(0));
  if (mode !== 'reel' || musicSrc || musicCtx !== outputContext) return;
  musicGain = musicCtx.createGain();
  musicGain.gain.value = 0;
  musicGain.connect(musicCtx.destination);
  const src = musicCtx.createBufferSource(); src.buffer = buf; src.loop = true; src.connect(musicGain);
  src.start();
  musicSrc = src;
  musicLevel(callerTalking ? 'user' : ttsActive ? 'talk' : 'idle');
  window.__musicState = () => ({ ctx: musicCtx.state, level: musicLevelNow, gain: +musicGain.gain.value.toFixed(2), playing: !!musicSrc });
  } finally { musicStarting = false; }
};
const stopMusic = (ms = 300) => {
  if (!musicSrc || !musicCtx) { musicSrc = null; return; }
  const t = musicCtx.currentTime, src = musicSrc;
  try {
    musicGain.gain.cancelScheduledValues(t);
    musicGain.gain.setValueAtTime(musicGain.gain.value, t);
    musicGain.gain.linearRampToValueAtTime(0, t + ms / 1000);
    src.stop(t + ms / 1000 + 0.02);
  } catch { /* already stopped */ }
  musicSrc = null;
};
// Phones only allow audio after a tap: resume the music context on the first one.
document.addEventListener('pointerdown', () => { if (outputContext && outputContext.state === 'suspended') outputContext.resume(); if (mode === 'reel') startMusic(); });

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

// Cuts his voice at once. The output itself stays open (the reel music lives on
// it); only closeOutput(), when the call ends, shuts it down.
const stopPlaybackImmediately = () => {
  sourceNodes.forEach(node => { try { node.stop(0); } catch { /* already stopped */ } });
  sourceNodes = [];
  sourceEndPromises = [];
  playhead = outputContext ? outputContext.currentTime : 0;
};
const closeOutput = () => {
  stopPlaybackImmediately();
  if (outputContext && outputContext.state !== 'closed') outputContext.close();
  outputContext = null; musicCtx = null; musicSrc = null; musicGain = null;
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
  // While the persona is talking, only a human voice may interrupt her
  // (shared/voicegate.js); bangs, clicks and clatter no longer do. When she
  // is quiet, any speech still starts the caller's turn, even a short "yes".
  const voiceGate = window.createVoiceGate ? window.createVoiceGate() : null;
  let voiceHeard = 0;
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
      // Once the caller is talking, only a human voice keeps the turn open:
      // claps, bangs or music after their last word no longer stop it ending.
      if (!voiceGate || !isSpeaking || voiceHeard >= 3) lastSpeechTs = now;
      if (!loudSince) loudSince = now;
      if (!isSpeaking && (voiceGate ? voiceHeard >= (ttsActive ? 9 : 3) : now - loudSince >= 120) && now > quietUntil) { isSpeaking = true; callerTalking = true; musicLevel('user'); socket.send(JSON.stringify({ type: 'speech_start' })); }
    } else {
      if (now - lastSpeechTs > 80) loudSince = 0;
      if (isSpeaking && now - lastSpeechTs >= silenceMs) { isSpeaking = false; callerTalking = false; musicLevel(ttsActive ? 'talk' : 'idle'); socket.send(JSON.stringify({ type: 'speech_end' })); }
    }
    const merged = new Float32Array(sampleBuffer.length + downsampled.length);
    merged.set(sampleBuffer); merged.set(downsampled, sampleBuffer.length); sampleBuffer = merged;
    let offset = 0;
    while (sampleBuffer.length - offset >= FRAME_SIZE) {
      const pcm16 = new Int16Array(FRAME_SIZE);
      for (let i = 0; i < FRAME_SIZE; i += 1) { const s = Math.max(-1, Math.min(1, sampleBuffer[offset + i])); pcm16[i] = s < 0 ? s * 0x8000 : s * 0x7fff; }
      if (voiceGate) voiceHeard = voiceGate(sampleBuffer.subarray(offset, offset + FRAME_SIZE), threshold);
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
    if (event.data instanceof ArrayBuffer) { if (!ttsActive && !callerTalking) musicLevel('talk'); ttsActive = true; if (!document.body.classList.contains('speaking')) setStatus('Talking', 'connected'); processBinaryChunk(event.data); return; }
    try {
      const message = JSON.parse(event.data);
      if (message.type === 'tts_start') { if (!callerTalking) musicLevel('talk'); ttsActive = true; ttsSampleRate = message.sample_rate ?? 16000; setStatus('Talking', 'connected'); }
      if (message.type === 'capture_pause') { resumeCaptureAfterPlayback = false; backendCapturePaused = true; syncCapture(); }
      if (message.type === 'capture_resume') { resumeCaptureAfterPlayback = true; resumeAfterPlayback(); }
      if (message.type === 'tts_end') {
        const pending = [...sourceEndPromises];
        const finish = () => { ttsActive = false; if (!callerTalking) musicLevel('idle'); setStatus('Listening', 'connected'); if (resumeCaptureAfterPlayback) resumeAfterPlayback(); };
        if (pending.length) Promise.all(pending).then(finish); else finish();
      }
      if (message.type === 'tts_stop') { musicLevel(callerTalking ? 'user' : 'idle'); stopPlaybackImmediately(); ttsActive = false; setStatus('Listening', 'connected'); }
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
  closeOutput();
  // Back to the profile: step back in history when that is where they came from (so Back from the profile never reopens the call), otherwise replace this page.
  try { if (document.referrer && new URL(document.referrer).pathname === '/osho/' && history.length > 1) { history.back(); return; } } catch (_) { /* fall through */ }
  location.replace('/osho/');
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
  if (mode === 'reel') startMusic(); else stopMusic(400);   // this tap also lets phones play it
  switching = true;
  mic?.stop(); mic = null;
  if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) ws.close();
  stopPlaybackImmediately();
  backendCapturePaused = false; resumeCaptureAfterPlayback = false; ttsActive = false;
  setTimeout(() => { switching = false; connect(); }, 150);
};
modeButtons.forEach(b => b.addEventListener('click', () => setMode(b.dataset.mode)));
backButton.addEventListener('click', endCall);
connect();
