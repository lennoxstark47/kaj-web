# Kaj web

The web app for Kaj. React, Vite and Tailwind. It needs `kaj-api` beside it in the same folder.

## Start

You need Node 22 or later.

```sh
cd kaj-api && npm install
cd ../kaj-web && npm install
npm run dev:local
```

Open http://localhost:5173 and sign in as `priya@example.com` with `sample password`. The API's README explains what this starts, and how to use another database.

## Commands

| Command             | What it does                                                                                          |
| ------------------- | ----------------------------------------------------------------------------------------------------- |
| `npm run dev:local` | Private database, API and web app                                                                     |
| `npm run dev:all`   | API and web app, with the database in `kaj-api/.env`                                                  |
| `npm run dev`       | The web app alone. Set `KAJ_API_URL` if the API isn't on port 4000                                    |
| `npm run check`     | Types, lint, formatting and unit tests                                                                |
| `npm run test:e2e`  | Browser tests against the real API and a new database. Once, first: `npx playwright install chromium` |
| `npm run api:types` | Rewrites `src/api/schema.d.ts` from the API's `openapi.json`                                          |
| `npm run build`     | Writes `dist`                                                                                         |

## How it is arranged

- `src/pages` has one file for each screen, `src/layout` the frame around them, `src/components` the shared parts.
- `src/api` calls the server. Its types come from the API, so don't edit `schema.d.ts`.
- `src/styles.css` holds every colour, text style and shadow, in light and dark. The lint refuses a colour anywhere else, and `dark:`.

Hide or show things by the `permissions` the server sends, never by a role's name. The server checks again either way.

In production, serve `dist` and `/api` from the same address. [deploy/CLOUDFRONT.md](deploy/CLOUDFRONT.md) does this with S3 and CloudFront. Fonts are included, and nothing loads from another server.

GitHub Actions checks every pull request and deploys pushes to `dev` and `prod`: [deploy/PIPELINE.md](deploy/PIPELINE.md).
