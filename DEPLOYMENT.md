# Deployment

The frontend can be hosted on Vercel. Multiplayer and player-photo API routes need the
long-running Node.js server in `server.ts`; deploy it to a host that supports persistent
WebSocket connections.

## Backend

Build with `npm run build` and start with `npm start`. Set:

- `NODE_ENV=production`
- `FRONTEND_ORIGIN` to the exact public origin of the Vercel site, including `https://`
  and without a trailing slash

The backend serves HTTP endpoints and `/ws` from the same origin. Keep it running as a
single instance because active auction rooms are held in server memory.

## Vercel frontend

Import the GitHub repository into Vercel and use the Vite defaults (build command
`npm run build`, output directory `dist`). Set `VITE_SERVER_URL` to the backend's public
HTTP origin, such as `https://your-backend.example.com`, without a trailing slash. The
frontend uses this origin for both API requests and its secure WebSocket connection.

For local development, leave `VITE_SERVER_URL` empty; the app uses the current host.
