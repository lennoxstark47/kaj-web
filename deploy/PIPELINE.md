# Pipeline

GitHub Actions checks every pull request, and every push to `dev` and `prod`. A push that passes is deployed: `dev` to `dev.kaaj.space`, `prod` to `www.kaaj.space`. Deploying is off until you turn it on for each environment.

The server has its own pipeline, described in `deploy/PIPELINE.md` of `kaj-api`. **When both repositories changed, push `kaj-api` first and wait until it is green.** The browser tests here use `kaj-api` from the branch with the same name.

## What happens

1. Types, lint, formatting, unit tests and the build.
2. The browser tests, against the real API and a new database. Four machines share them, each with its own database, so a test can't rely on what another one left behind. They also check that `src/api/schema.d.ts` matches the API. The speed test of a full board only warns, because GitHub's machines vary in speed.
3. The files that were checked go to S3, and CloudFront's copy is cleared.
4. GitHub checks that the address serves the new version.

GitHub signs in to AWS without a stored key. AWS trusts only the branch of that environment, and allows only adding files to its bucket and clearing its distribution. Old files stay in the bucket, for people who still have the earlier page open.

**To undo a release:** `git revert` the commit on `dev`, and release again. To be faster, open the last good run in Actions and choose Re-run all jobs. GitHub allows that for 30 days.

## Set it up

Do development first. The environment must already work, set up with [CLOUDFRONT.md](CLOUDFRONT.md).

### 1. Let the browser tests read `kaj-api`

On your own computer:

```sh
ssh-keygen -t ed25519 -N "" -C kaj-web-reads-kaj-api -f ~/.ssh/kaj-api-read
```

- In `kaj-api`: Settings, Deploy keys, add `~/.ssh/kaj-api-read.pub`, **without** write access.
- In `kaj-web`: Settings, Secrets and variables, Actions, add the secret `KAJ_API_READ_KEY`. Copy it with `pbcopy < ~/.ssh/kaj-api-read`.

Then delete both files from your computer.

**Check:** re-run the pipeline on `dev`. Everything is green, and the deployment is skipped.

### 2. Let GitHub upload to AWS

The summary page of that run shows a line that starts with `repo:`. It names your repository and the branch, with their ID numbers.

In AWS, open CloudFormation and create a stack from [aws/github-deploy.yml](aws/github-deploy.yml). Name it `kaj-web-deploy-dev`, and fill in that line, the bucket and the distribution. For production, make a second stack with the line from a run on `prod`, and choose `no` for CreateGitHubLogin, because the first stack made it already.

**Check:** the stack says CREATE_COMPLETE, and its Outputs show `RoleArn`.

### 3. Fill in GitHub

In `kaj-web`: Settings, Secrets and variables, Actions, Variables. None of these are secret.

| Name                                            | Value                               |
| ----------------------------------------------- | ----------------------------------- |
| `AWS_REGION`                                    | The region of the buckets           |
| `AWS_ROLE_DEV`, `AWS_ROLE_PROD`                 | `RoleArn` of the stack              |
| `WEB_BUCKET_DEV`, `WEB_BUCKET_PROD`             | The bucket, only the name           |
| `WEB_DISTRIBUTION_DEV`, `WEB_DISTRIBUTION_PROD` | The distribution's ID               |
| `DEPLOY_DEV`, `DEPLOY_PROD`                     | `on`, when everything else is ready |

### 4. Try it

Re-run all jobs of the latest run on `dev`.

**Check:** the run is green, and `https://dev.kaaj.space` opens.

## When it fails

| The run says                                              | Do this                                                                                           |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| "Not authorized to perform sts:AssumeRoleWithWebIdentity" | `GitHubSubject` in the stack isn't exactly the line on the summary page, or `AWS_ROLE_…` is wrong |
| "AccessDenied" while uploading                            | The stack has another bucket than `WEB_BUCKET_…`                                                  |
| The types don't match the API                             | `npm run openapi` in `kaj-api`, then `npm run api:types` here. Push `kaj-api` first               |
| "does not serve the new version"                          | `WEB_DISTRIBUTION_…` or the bucket belongs to another environment                                 |
