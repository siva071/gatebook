# GateBook

An apartment gate register that works without a watchman. Next.js + PostgreSQL.

- `/` gate tablet: the visitor takes a photo, then gives room number, name, phone and reason. On leaving they enter their phone number.
- `/owner` resident: sees who is at the gate and lets them in or not. A request closes after 5 minutes without an answer.
- `/admin` register with photo, reason, in and out times, filters and CSV download; add rooms and reset PINs.

The app opens in English. The button at the top right switches to Telugu.

## Run it locally (Node.js 20.9 or newer)

```
npm install
npm run setup     # shows the admin password and gate PIN
npm run dev
```

Open http://localhost:3000/admin first and add a room.

## Run it in GitHub

Open https://codespaces.new/siva071/gatebook and choose Create codespace. The admin password and gate PIN appear in the terminal. For trying out only: the app stops when the codespace stops.

## Database

With `DATABASE_URL` empty, a local PostgreSQL (PGlite) runs from the `.data` folder. For real use, set `DATABASE_URL`. Tables are created automatically.

## Vercel

1. Import this repository and set `ADMIN_PASSWORD` (long, not used anywhere else).
2. Under Storage, connect Neon (PostgreSQL). `DATABASE_URL` is added for you. Then redeploy.
3. Log in at `/admin`. The gate tablet PIN is on the Flats tab.

## Before using it at a real gate

- The camera needs HTTPS. Vercel provides it. On your own server, also set `COOKIE_SECURE=1`.
- Residents see a visitor only while their page is open. There is no notification to a closed phone yet.
- The gate lock is not connected. The in time is when the resident approved.
- Photos and phone numbers are stored. Tell visitors, and decide how long to keep them.
