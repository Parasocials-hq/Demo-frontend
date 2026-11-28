# Adding a creator

Use the creator-social-frontend skill with an Instagram profile URL or any creator reference. Do not edit `apps/creator-template` itself.

## Create the app

```sh
cd /Users/bunnyy/Documents/Parasocials/Demo-frontend
npm run add-creator -- virat-kohli
```

The public URL will be `https://demos.parasocials.co/virat-kohli/`.

## Invoke the skill

Mention `creator-social-frontend` and provide the Instagram URL or reference:

> Use creator-social-frontend for `https://www.instagram.com/virat.kohli/`. Customize `apps/virat-kohli` in the Parasocials monorepo. Preserve template behavior, retrieve a public portrait when possible, and report any fallback image.

The skill updates the creator copy, portrait, `app.js`, `conversation.html`, `config.js`, `.env.example`, and `README.txt` in the new folder. It must not modify the template.

## Connect and test

The matching backend route should be `/ws/audio/virat-kohli`. Set one Vercel
environment variable, `NEXT_PUBLIC_BACKEND_WS_BASE_URL`, to
`wss://finished-yorkshire-subscribers-charm.trycloudflare.com/ws/audio`; each app appends its own creator slug.
Run `npm run dev`, open `http://localhost:4173/virat-kohli/`, test the full voice flow, then commit and push:

```sh
git add apps/virat-kohli
git commit -m "Add Virat Kohli creator frontend"
git push
```
