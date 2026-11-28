PARASOCIALS FRONTEND — LEO MESSI DEMO

This independent, unofficial static demo is branded from public information
about Argentine footballer Lionel Messi. It does not claim affiliation,
endorsement, or that any voice/persona is authorised by Leo Messi.

ATTRIBUTION
Portrait: FC Barcelona public player-profile image, retrieved 2026-11-28.
Profile reference supplied for this app: https://www.instagram.com/leomessi/

CUSTOMIZATION
- Name: Leo Messi
- Tagline: The Beautiful Game
- Topics: Football, Teamwork, Determination
- Conversation identifier: leomessi

BACKEND CONFIGURATION
The local fallback is ws://127.0.0.1:8000/ws/audio/leomessi.
Set one deployment-wide NEXT_PUBLIC_BACKEND_WS_BASE_URL to
wss://finished-yorkshire-subscribers-charm.trycloudflare.com/ws/audio; this app appends /leomessi automatically.

The frontend contains no backend, credentials, or authorised voice persona.
The /ws/audio/leomessi backend route must be explicitly provisioned and
approved before enabling calls.
