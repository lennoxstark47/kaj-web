# Put the web app on S3 and CloudFront

The web app is plain React files. S3 stores them, and CloudFront serves them. CloudFront also passes `/api/*` and `/mcp` to Kaj's server, so the browser sees one address. Sign-in depends on that: **a CloudFront distribution with only the S3 origin will show the sign-in page, but nobody can sign in.**

Do the server first. Its instructions are in `kaj-api/deploy/DEPLOY.md`.

## 1. Build and upload

You need Node 22 or later. There are no settings to fill in.

```sh
npm ci && npm run build
aws s3 sync dist/assets s3://BUCKET/assets --cache-control "public,max-age=31536000,immutable"
aws s3 sync dist s3://BUCKET --exclude "assets/*" --cache-control "no-cache"
```

Keep this order, so the new page never asks for a file that isn't there yet. The bucket stays private: leave "Block all public access" on, and don't turn on static website hosting.

## 2. Create the distribution

**Certificate:** make one in AWS Certificate Manager for the address people will type, in the region **us-east-1**. CloudFront only accepts certificates from there. Add that address as an alternate domain name, and point its DNS at the distribution.

**Origins:**

|                  | S3                                                              | Server                                                                              |
| ---------------- | --------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Domain           | The bucket                                                      | `API_DOMAIN`, such as `kaj-api.example.com`                                         |
| Access           | Origin access control. Copy the bucket policy it offers into S3 | HTTPS only, at least TLS 1.2                                                        |
| Custom header    | None                                                            | `X-Origin-Secret` with the value of `ORIGIN_SECRET` from the server's `deploy/.env` |
| Response timeout | Default                                                         | 60 seconds                                                                          |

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

**Logs:** if you turn on CloudFront's access logs, leave out the query string and cookies. Searches can hold issue text.

## 3. Check

```sh
curl -s https://KAJ_URL/api/v1/health                                      # {"ok":true}
curl -s -o /dev/null -w '%{http_code}\n' https://KAJ_URL/api/v1/me         # 401
curl -s -o /dev/null -w '%{http_code}\n' -X POST https://KAJ_URL/mcp       # 401
curl -s -o /dev/null -w '%{http_code}\n' https://KAJ_URL/w/x/projects      # 200
```

A 403 on the second or third means the `X-Origin-Secret` header is missing or wrong. Then sign in, open a project, and reload the page.

## Later

To update, repeat step 1, then `aws cloudfront create-invalidation --distribution-id ID --paths "/index.html" "/theme.js" "/logo.svg"`. If the server also changed, update the server first.
