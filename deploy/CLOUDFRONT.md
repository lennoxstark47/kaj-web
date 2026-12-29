# Put the web app on S3 and CloudFront

The web app is plain React files. S3 stores them, and CloudFront serves them. CloudFront also passes `/api/*` and `/mcp` to Kaj's server, so the browser sees one address. Sign-in depends on that: **a CloudFront distribution with only the S3 origin will show the sign-in page, but nobody can sign in.**

Do the server first. Its instructions are in `kaj-api`, in `deploy/DEPLOY-DEV.md` and `deploy/DEPLOY-PROD.md`.

Production and development are the same steps done twice, with nothing shared except the certificate:

|                                              | Production                                  | Development                                |
| -------------------------------------------- | ------------------------------------------- | ------------------------------------------ |
| Address                                      | `www.kaaj.space`                            | `dev.kaaj.space`                           |
| Branch of `kaj-web`                          | `prod`                                      | `dev`                                      |
| Server origin                                | `api.kaaj.space`                            | `dev-api.kaaj.space`                       |
| Command that shows the secret, on the server | `grep PROD /opt/kaj/prod/deploy/nginx/.env` | `grep DEV /root/kaj-api/deploy/nginx/.env` |
| S3 bucket and CloudFront distribution        | Its own                                     | Its own                                    |

Set up development first. A mistake there costs nothing. The secret is the part after `=`. Once production is set up, its folder holds both secrets, so development's command becomes `grep DEV /opt/kaj/prod/deploy/nginx/.env`.

## 1. Build and upload

You need Node 22 or later. There are no settings to fill in: the same build works for both. Put in the bucket of the environment.

```sh
git switch dev          # or prod
npm ci && npm run build
aws s3 sync dist/assets s3://BUCKET/assets --cache-control "public,max-age=31536000,immutable"
aws s3 sync dist s3://BUCKET --exclude "assets/*" --cache-control "no-cache"
```

Keep this order, so the new page never asks for a file that isn't there yet. The buckets stay private: leave "Block all public access" on, and don't turn on static website hosting.

## 2. Create the distribution

**Certificate:** make one in AWS Certificate Manager for `kaaj.space` and `*.kaaj.space`, in the region **us-east-1**. CloudFront only accepts certificates from there. Route 53 can add the records that prove the domain is yours. Both distributions use it.

**Name:** add `www.kaaj.space` or `dev.kaaj.space` as the alternate domain name. In Route 53, add an `A` and an `AAAA` record for it, as an alias to the distribution. `kaaj.space` without `www` opens nothing until you also send it to `www`.

**Origins:**

|                  | S3                                                              | Server                                           |
| ---------------- | --------------------------------------------------------------- | ------------------------------------------------ |
| Domain           | The bucket                                                      | `api.kaaj.space` or `dev-api.kaaj.space`         |
| Access           | Origin access control. Copy the bucket policy it offers into S3 | HTTPS only, at least TLS 1.2                     |
| Custom header    | None                                                            | `X-Origin-Secret` with this environment's secret |
| Response timeout | Default                                                         | 60 seconds                                       |

**Behaviours:**

|                            | `/api/*`                                     | `/mcp`                      | Default (`*`)          |
| -------------------------- | -------------------------------------------- | --------------------------- | ---------------------- |
| Origin                     | Server                                       | Server                      | S3                     |
| Viewer protocol            | HTTPS only                                   | HTTPS only                  | Redirect HTTP to HTTPS |
| Allowed methods            | GET, HEAD, OPTIONS, PUT, POST, PATCH, DELETE | The same                    | GET, HEAD              |
| Cache policy               | `CachingDisabled`                            | `CachingDisabled`           | `CachingOptimized`     |
| Origin request policy      | `AllViewerExceptHostHeader`                  | `AllViewerExceptHostHeader` | None                   |
| Function on viewer request | None                                         | None                        | `spa-routing.js`       |
| Response headers policy    | None                                         | None                        | See below              |

`CachingDisabled` matters: with caching, one person could be shown another person's data.

**Function:** in CloudFront, Functions, create one from `deploy/spa-routing.js`, publish it, and attach it to the default behaviour. It makes addresses such as `/w/example/OPS/board` open the app. Don't set custom error responses for 403 or 404 instead, as many guides suggest. Those also apply to the API, and would replace its error messages with a web page.

**Response headers policy** for the default behaviour:

| Header                    | Value                                                                                                                                                                                                                      |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Content-Security-Policy   | `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'` |
| Strict-Transport-Security | `max-age=31536000`                                                                                                                                                                                                         |
| X-Content-Type-Options    | `nosniff`                                                                                                                                                                                                                  |
| X-Frame-Options           | `DENY`                                                                                                                                                                                                                     |
| Referrer-Policy           | `no-referrer`                                                                                                                                                                                                              |

Attached files come through `/api/*`. If they have a CloudFront distribution of their own (`deploy/ATTACHMENTS.md` in `kaj-api`), add its address to `img-src`: `https://cdn.kaaj.space` for production, `https://dev-cdn.kaaj.space` for development. The two then need a policy each. `npm run test:e2e` runs with this same policy, from `vite.config.ts`. Change both together.

**Logs:** if you turn on CloudFront's access logs, leave out the query string and cookies. Searches can hold issue text.

## 3. Check

For production. For development, use `dev.kaaj.space`.

```sh
curl -s https://www.kaaj.space/api/v1/health                                      # {"ok":true}
curl -s -o /dev/null -w '%{http_code}\n' https://www.kaaj.space/api/v1/me         # 401
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://www.kaaj.space/mcp       # 401
curl -s -o /dev/null -w '%{http_code}\n' https://www.kaaj.space/w/x/projects      # 200
```

A 403 on the second or third means the `X-Origin-Secret` header is missing, wrong, or belongs to the other environment. Then sign in, open a project, and reload the page.

If you connect Claude Code to both, give development another name, so they don't get mixed up: change `kaj` to `kaj-dev` in the command that the Claude connection screen shows.

## Later

Once the [pipeline](PIPELINE.md) is on, a push to `dev` or `prod` does this by itself. By hand: upload to development first. When it works, merge `dev` into `prod` and upload that. Each time, repeat step 1, then `aws cloudfront create-invalidation --distribution-id ID --paths "/index.html" "/theme.js" "/logo.svg"`. If the server also changed, update the server first.
