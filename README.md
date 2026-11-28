# Parasocials creator frontends

One GitHub monorepo for static creator demos. The reusable starting point is in
`apps/creator-template/`. Copy it into `apps/<slug>/`, customize it with the
creator-social-frontend skill, then run `npm run build`.

See `docs/ADDING_CREATORS.md` for the workflow and `npm run add-creator -- <slug>` helper.

## Local preview and backend testing

```sh
npm run dev
```

Start the FastAPI backend separately (the backend defaults to port 8000), then
open `http://localhost:4173/creator-template/` after adding a creator. On localhost, each demo uses a
`ws://127.0.0.1:8000/ws/audio/<persona>` URL automatically. The local server
also exposes `/api/config.js`, matching the deployed Vercel layout.

For a new persona, update that app's `config.js` with the exact local backend
route, and update the production fallback in the same file. The `/api/config.js`
runtime value takes precedence when the app is deployed.

## Deploy

Import this repository into Vercel, keep the build command as `npm run build`,
and attach `demos.parasocials.co`. Set one deployment-wide
`NEXT_PUBLIC_BACKEND_WS_BASE_URL` to the WebSocket base, for example
`wss://finished-yorkshire-subscribers-charm.trycloudflare.com/ws/audio`. Each static demo appends its own creator
identifier automatically. The static demos will be available at
`https://demos.parasocials.co/<slug>/`.

The existing backend exposes persona routes under `/ws/audio/<persona>`. Add
the matching approved persona route before enabling production calls.
