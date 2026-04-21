# Drive Harbor

Drive Harbor is a deployable Next.js App Router app for Vercel that acts as a personal Google Drive file manager.

It is built for the exact use case in this repo:

- one admin uploader
- Google login
- files stored in a specific folder in your personal Google Drive
- public reader links that friends can open and download
- minimal setup with environment variables only
- Vercel-safe upload architecture

## What You Get

- Admin-only Google sign-in with `next-auth`
- Dashboard UI for upload, list, share, revoke, and trash
- Uploads land in one configured Google Drive folder
- Public links use Google Drive `anyone` reader permission
- Public links can be revoked at any time
- No database required
- Vercel-friendly direct-to-Google resumable uploads

## System Design

### High-level architecture

```mermaid
flowchart LR
    A["Admin Browser"] --> B["Next.js App Router UI"]
    B --> C["NextAuth Google OAuth"]
    C --> D["Google OAuth"]
    B --> E["Next.js Route Handlers"]
    E --> F["Google Drive API"]
    A --> G["Direct resumable upload PUTs"]
    G --> F
```

### Request flow

1. You sign in with your Google account.
2. `next-auth` issues an encrypted session cookie.
3. Admin-only route handlers use that session to refresh Drive access when needed.
4. For uploads, the backend creates a Google Drive resumable upload session.
5. The browser uploads file bytes directly to Google Drive, not through Vercel.
6. Listing, sharing, revoking sharing, and trashing files happen through authenticated server routes.

### Security model

- Only the email in `GOOGLE_ADMIN_EMAIL` is allowed to sign in.
- All file operations are limited to files inside `GOOGLE_DRIVE_FOLDER_ID`.
- Public links are opt-in per file.
- Public link reset removes `anyone` permissions.
- Delete is implemented as "move to Drive trash" for safety.

## Why This Upload Strategy

Vercel Functions currently have a request body limit of 4.5 MB, so proxying file uploads through a Next.js route is the wrong fit for a Drive manager.

### Options compared

| Approach | Pros | Cons | Verdict |
| --- | --- | --- | --- |
| Backend proxy upload through Next.js route | Simplest code path | Breaks on larger uploads on Vercel, wastes server bandwidth, slower | Not recommended |
| Browser uploads directly with a Google OAuth access token | Fast, no proxy | Exposes Drive-scoped token to browser JavaScript | Acceptable, but less clean |
| Server creates resumable upload session, browser uploads to Google | Keeps file bytes off Vercel, keeps Google tokens on the server, scales better | Slightly more code | Best choice here |

### Decision

This app uses:

- `next-auth` for admin login
- server-side Google token refresh for Drive API actions
- resumable upload session creation on the server
- direct browser `PUT` uploads to the Google resumable session URL

That gives the best balance of security, simplicity, and Vercel compatibility.

## Exact Project Structure

```text
.
├── .env.example
├── .gitignore
├── README.md
├── app
│   ├── api
│   │   ├── auth
│   │   │   └── [...nextauth]
│   │   │       └── route.ts
│   │   └── files
│   │       ├── [fileId]
│   │       │   ├── route.ts
│   │       │   └── share
│   │       │       └── route.ts
│   │       ├── route.ts
│   │       └── upload-session
│   │           └── route.ts
│   ├── dashboard
│   │   └── page.tsx
│   ├── globals.css
│   ├── layout.tsx
│   └── page.tsx
├── components
│   ├── dashboard-client.tsx
│   ├── sign-in-card.tsx
│   └── sign-out-button.tsx
├── lib
│   ├── admin-auth.ts
│   ├── auth-options.ts
│   ├── drive.ts
│   ├── env.ts
│   └── http.ts
├── next-env.d.ts
├── package.json
├── tsconfig.json
└── types
    ├── drive.ts
    └── next-auth.d.ts
```

## Environment Variables

See [.env.example](./.env.example).

```env
NEXTAUTH_URL=http://localhost:3000
NEXTAUTH_SECRET=replace-with-a-long-random-string
GOOGLE_CLIENT_ID=your-google-oauth-client-id
GOOGLE_CLIENT_SECRET=your-google-oauth-client-secret
GOOGLE_ADMIN_EMAIL=you@gmail.com
GOOGLE_DRIVE_FOLDER_ID=your-drive-folder-id
```

### Notes

- `GOOGLE_ADMIN_EMAIL` should be the exact Gmail or Google Workspace address allowed to sign in.
- `GOOGLE_DRIVE_FOLDER_ID` is the folder ID from `https://drive.google.com/drive/folders/<FOLDER_ID>`.
- Generate `NEXTAUTH_SECRET` with:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"
```

## Google Cloud Setup

1. Create a Google Cloud project.
2. Enable the Google Drive API.
3. Configure the OAuth consent screen.
4. Because this app is only for you, keeping the consent screen in `Testing` is fine.
5. Add your admin Google account as a test user if the app is not published.
6. Create OAuth credentials of type `Web application`.
7. Add these redirect URIs:

```text
http://localhost:3000/api/auth/callback/google
https://YOUR-PRODUCTION-DOMAIN/api/auth/callback/google
```

8. Create a dedicated Google Drive folder for this app.
9. Copy that folder ID into `GOOGLE_DRIVE_FOLDER_ID`.

## Local Setup

1. Copy `.env.example` to `.env.local`.
2. Fill in all environment variables.
3. Install dependencies.
4. Start the dev server.

```bash
npm install
npm run dev
```

Open `http://localhost:3000`, sign in with the configured admin account, and you should land on the dashboard.

## Vercel Deployment Steps

1. Push this repo to GitHub, GitLab, or Bitbucket.
2. Import the project into Vercel.
3. Add all environment variables from `.env.example` in the Vercel project settings.
4. Set `NEXTAUTH_URL` to your production URL, for example:

```text
https://your-app.vercel.app
```

5. Redeploy after setting env vars.
6. In Google Cloud, add the production callback URL:

```text
https://your-app.vercel.app/api/auth/callback/google
```

7. Visit the deployed URL and sign in as the admin account.

## Behavior and API Notes

### Upload

- The app calls `POST /api/files/upload-session`.
- The server creates a Google Drive resumable upload session with the configured folder as the parent.
- The browser uploads the file in 8 MB chunks directly to Google.

### List files

- `GET /api/files`
- Shows files only from the configured folder
- Excludes trashed files

### Create public link

- `POST /api/files/[fileId]/share`
- Creates `type=anyone, role=reader`

### Reset sharing

- `DELETE /api/files/[fileId]/share`
- Removes `anyone` permissions from the file

### Delete

- `DELETE /api/files/[fileId]`
- Moves the file to Google Drive trash instead of hard-deleting it

If you want permanent deletion, swap the implementation in `lib/drive.ts` from the current `PATCH { trashed: true }` approach to Drive's `files.delete`.

## Troubleshooting

### `AccessDenied` on sign-in

- Check `GOOGLE_ADMIN_EMAIL`
- Make sure you are signing in with the same Google account
- If your Google account email is unverified, Google sign-in should be fixed before using this app

### File actions fail with `401`

- Your refresh token may be missing or revoked
- Sign out and sign in again
- If Google still does not issue a refresh token, remove the app from your Google account permissions and sign in again

### Upload works locally but not through a backend proxy

- That is expected on Vercel for larger files
- This app intentionally bypasses Vercel for file bytes

### Share link does not open publicly

- Make sure the file has `Public link on` in the dashboard
- Some file types open in Drive preview first and download from there

### Folder errors or missing files

- Confirm `GOOGLE_DRIVE_FOLDER_ID` is correct
- Make sure the admin Google account owns or can access that folder

### Google sign-in callback mismatch

- Re-check both redirect URIs in Google Cloud
- Local:
  `http://localhost:3000/api/auth/callback/google`
- Production:
  `https://your-domain/api/auth/callback/google`

## Security Notes

### Good defaults in this app

- Single admin allowlist
- Folder-scoped file operations
- Encrypted `next-auth` JWT session cookies
- No broad file upload proxy through Vercel
- Public sharing is explicit and reversible
- Delete goes to trash

### Important tradeoff

To keep setup minimal, this app uses `next-auth` JWT sessions and stores Google OAuth refresh information in the encrypted session cookie used by `next-auth`.

That is a reasonable tradeoff for:

- one admin
- one private app
- minimal infrastructure

If you want stricter server-side custody of OAuth refresh tokens, add a database-backed session or token store and move token persistence off cookies.

### Scope choice

This app requests the full Google Drive scope:

```text
https://www.googleapis.com/auth/drive
```

That is the most reliable scope for:

- folder queries
- upload into a chosen folder
- listing files
- toggling sharing permissions
- trashing files

Because the app is single-admin and folder-scoped in code, this is a practical choice here. If you want tighter Google scopes, expect more setup friction and edge cases.

## Limitations

- Single admin only
- No friend accounts inside the app itself; friends only use public Drive links
- Upload resume is chunked within the active browser session, but not persisted across full page reloads
- Public links are truly public to anyone who has the URL
- Delete is soft delete to trash, not permanent delete
- No audit log or upload history beyond what Google Drive already provides

## Best Workarounds If You Outgrow This Setup

### If you need multiple admins

- Add a database and a proper admin user table
- Move from one email allowlist to role-based access control

### If you need very large uploads with persistent resume

- Store resumable upload session metadata server-side
- Or move upload orchestration to a dedicated backend such as Cloud Run

### If you need stricter token storage

- Use a DB-backed session strategy
- Keep refresh tokens off encrypted cookies

## Official References

- Vercel function limits:
  [https://vercel.com/docs/functions/limitations](https://vercel.com/docs/functions/limitations)
- Vercel guidance for bypassing the body size limit:
  [https://vercel.com/kb/guide/how-to-bypass-vercel-body-size-limit-serverless-functions](https://vercel.com/kb/guide/how-to-bypass-vercel-body-size-limit-serverless-functions)
- Google Drive uploads:
  [https://developers.google.com/drive/api/v3/manage-uploads](https://developers.google.com/drive/api/v3/manage-uploads)
- Google Drive sharing:
  [https://developers.google.com/workspace/drive/api/guides/manage-sharing](https://developers.google.com/workspace/drive/api/guides/manage-sharing)
- Google OAuth web server flow and offline access:
  [https://developers.google.com/identity/protocols/oauth2/web-server](https://developers.google.com/identity/protocols/oauth2/web-server)
