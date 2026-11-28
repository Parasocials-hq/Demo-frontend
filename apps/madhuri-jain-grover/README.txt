PARASOCIALS FRONTEND — MADHURI JAIN GROVER

Open index.html to customize the page. No build step is required.

CREATOR CUSTOMIZATION
The landing page and call screen are customized for Madhuri Jain Grover using
the supplied portrait at assets/madhuri-grover.jpg. The conversation identifier
is "madhuri-grover".

CALL SCREEN
The call screen automatically center-crops the selected portrait to a 1:1
square before applying the circular mask. It includes a 15-minute timer, mute,
speaker, and end-call controls.

BACKEND CLIENT
The full browser-side audio client from the Swaroop frontend is included:
- WebSocket connection
- 16 kHz PCM16 microphone streaming in 20 ms frames
- Calibrated voice activity detection (speech_start / speech_end)
- PCM16 TTS playback queue
- tts_start, tts_end, tts_stop, capture_pause, and capture_resume controls
- microphone, audio, socket, and timer cleanup on end call

CONFIGURATION
For Vercel, set this environment variable and redeploy:
  NEXT_PUBLIC_BACKEND_WS_BASE_URL=wss://demo-api.parasocials.co/ws/audio
  (this app appends /madhuri-jain automatically)

api/config.js makes that Vercel environment variable available to the static
call page at runtime. For another host, set window.CREATOR_BACKEND_WS_URL in
config.js instead. Copy .env.example as your starting point.

The expected backend route is /ws/audio/madhuri-jain. This frontend does
not include that backend service or credentials.
