PARASOCIALS FRONTEND — MADHURI JAIN GROVER

Open index.html to customize the page. No build step is required.

CREATOR CUSTOMIZATION
The public Instagram profile for Madhuri Jain Grover (@madsj30) was used for
the name, positioning, and conversation topics. The portrait supplied by the
user was downloaded from:
https://www.indianfilmhistory.com/actress/madhuri-grover
and saved locally as assets/madhuri-grover.jpg.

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
  NEXT_PUBLIC_BACKEND_WS_URL=wss://YOUR-BACKEND-DOMAIN/ws/audio/madhuri-jain-grover

api/config.js makes that Vercel environment variable available to the static
call page at runtime. For another host, set window.CREATOR_BACKEND_WS_URL in
config.js instead. Copy .env.example as your starting point.

No backend service or credentials are contained in this ZIP.
