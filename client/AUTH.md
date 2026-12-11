# Google authentication

The `/auth` page uses Base UI for accessible buttons, custom CSS for the layout,
and the Better Auth React client for authentication. `/` redirects to `/auth`.
Google sign-in handles both new accounts and returning users.

## Local development

Run `pnpm dev` in `server`, then `pnpm dev` in `client` in a second terminal.
Open http://localhost:5173/auth. Vite uses a strict port so it cannot silently
switch to an origin the backend does not trust.

The frontend defaults to http://localhost:3000 for API requests. To change it,
copy `.env.example` to `.env.local` and set `VITE_API_URL`.
Keep Google secrets and the Better Auth secret in `server/.env` only.

The backend's `CLIENT_ORIGIN` must match the frontend origin (the default is
http://localhost:5173). In Google Cloud Console, the authorized redirect URI is
http://localhost:3000/api/auth/callback/google.

After Google completes sign-in, Better Auth returns to `/auth`, where the page
shows the signed-in user's name and email and provides a Sign out button.
Google callback errors and API connection failures show a retryable message.
Email/password authentication is disabled in the backend configuration.

## Checks

Run `pnpm build` and `pnpm lint` in `client`. Run `pnpm typecheck` and `pnpm test`
in `server`. Real Google OAuth additionally needs valid Google credentials,
the registered redirect URI, and a reachable MongoDB database.
