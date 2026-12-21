# Backend (AWS CDK)

One CDK stack, `ActuallyFinishTextbooks`, with everything sign-in and sync need:

| Piece | What it does |
| --- | --- |
| Cognito user pool | Email sign-up with a verification code, optional Google and Sign in with Apple, managed login pages |
| Cognito app client `web` | Public client (no secret), authorization code + PKCE, callback and logout URLs for localhost and the Pages site |
| SES (optional) | Sends Cognito's emails from your own address instead of Cognito's default sender |
| DynamoDB table | `PK = USER#<sub>`, `SK = <table>#<id>`, GSI `bySyncedAt`, on-demand billing, point-in-time recovery, deletion protection |
| HTTP API | `GET /sync` and `POST /sync` behind a Cognito JWT authorizer, CORS for the Pages origin and localhost, throttled to 20 req/s |
| Lambda `lambda/sync.ts` | The sync API from [`src/shared/sync-contract.ts`](../src/shared/sync-contract.ts): last write wins, server-stamped `syncedAt`, paged pulls |

CI runs `npm run typecheck`, `npm test` and `cdk synth` here. **CI never deploys**; you deploy from your machine.

## Prerequisites

- Node 22 and an AWS account.
- AWS CLI v2 signed in to that account (the one in `account` in `cdk.json`, currently `604795287654`), for example `aws configure sso` (or `aws configure` with an access key), and a default region set. Check with `aws sts get-caller-identity`.
- Bootstrap CDK once per account and region:
  ```sh
  cd infra
  npm ci
  npx cdk bootstrap
  ```

## Deploy

```sh
cd infra
npm ci
npm run deploy      # cdk deploy, saving outputs to cdk-outputs.json
npm run env         # writes ../.env.local from those outputs
```

The stack prints three outputs, one per app setting:

| Output | Setting |
| --- | --- |
| `ViteCognitoDomain` | `VITE_COGNITO_DOMAIN` |
| `ViteCognitoClientId` | `VITE_COGNITO_CLIENT_ID` |
| `ViteApiUrl` | `VITE_API_URL` |

- **Local dev:** `npm run env` writes them to `.env.local` at the repo root. Restart `npm run dev` afterwards.
- **GitHub Pages:** add the same three as repository variables (GitHub repo > Settings > Secrets and variables > Actions > Variables). The Pages workflow reads them on the next push to `main`. They are not secrets: they end up in the public JS bundle either way.

### Check it works

1. `npm run dev` at the repo root, open http://localhost:5173/actually-finish-textbooks/, sign in with email (Settings > Account), sign up and enter the emailed code.
2. Open the same URL in a second browser (or a private window), sign in as the same user.
3. Change something in one browser (start a book, write a note). Within about 10 seconds of the next sync, it shows in the other. Sync runs on edits, every minute, and when the tab regains focus.

## Settings (CDK context)

Set these in `cdk.json`, or per deploy with `-c key=value`. For values you'd rather not commit (like your email), put them in `~/.cdk.json` under `"context"`, which CDK reads on every run.

| Key | Default | Meaning |
| --- | --- | --- |
| `account` | `604795287654` | AWS account the stack deploys to. CDK refuses to deploy if your CLI is signed in to a different one |
| `siteUrl` | `https://chris-tamayo.github.io/actually-finish-textbooks/` | Pages URL: callback/logout URL and CORS origin |
| `localUrl` | `http://localhost:5173/actually-finish-textbooks/` | Dev server URL, same uses |
| `cognitoDomainPrefix` | `aft-<account id>` | Managed login domain `https://<prefix>.auth.<region>.amazoncognito.com` |
| `sesFromEmail` | unset | Send Cognito emails through SES from this address (see below) |
| `googleSignIn` | `false` | Turn on after creating the `aft/google` secret |
| `appleSignIn` | `false` | Turn on after creating the `aft/apple` secret |

The callback URLs must match exactly what the app sends, which is the page's origin and path with a trailing slash.

## Email through SES

Without `sesFromEmail`, Cognito sends verification and reset emails itself. That's limited to 50 emails a day, which is fine for one person getting started.

To send from your own address:

1. Verify the address in SES, **in the same region as the stack**:
   ```sh
   aws sesv2 create-email-identity --email-identity you@example.com
   ```
   Click the link in the email SES sends you.
2. Add `"sesFromEmail": "you@example.com"` to the context in `~/.cdk.json` and `npm run deploy` again.

**SES sandbox:** new SES accounts start in the sandbox, which only delivers to verified addresses. Verifying your own address (step 1) is enough for you to sign up. To let anyone else sign up, request production access in the SES console (Account dashboard > Request production access).

## Google sign-in

1. In Google Cloud Console > APIs & Services > Credentials, create an **OAuth client ID** of type *Web application*:
   - Authorized JavaScript origin: `https://<prefix>.auth.<region>.amazoncognito.com` (the `ViteCognitoDomain` output)
   - Authorized redirect URI: `https://<prefix>.auth.<region>.amazoncognito.com/oauth2/idpresponse`
2. Store the client id and secret in Secrets Manager (never in the repo):
   ```sh
   aws secretsmanager create-secret --name aft/google \
     --secret-string '{"clientId":"<client id>","clientSecret":"<client secret>"}'
   ```
3. Set `"googleSignIn": true` in `cdk.json` and `npm run deploy`.

## Sign in with Apple

1. In the Apple Developer account (Certificates, Identifiers & Profiles):
   - Create an **App ID** with *Sign in with Apple* enabled, if you don't have one.
   - Create a **Services ID** (this is the client id). Configure Sign in with Apple on it with domain `<prefix>.auth.<region>.amazoncognito.com` and return URL `https://<prefix>.auth.<region>.amazoncognito.com/oauth2/idpresponse`.
   - Create a **Key** with Sign in with Apple enabled and download the `.p8` file. Note its Key ID and your Team ID.
2. Store them in Secrets Manager:
   ```sh
   jq -n --arg servicesId "<services id>" --arg teamId "<team id>" --arg keyId "<key id>" \
     --arg privateKey "$(cat AuthKey_XXXXXXXXXX.p8)" '$ARGS.named' > /tmp/apple.json
   aws secretsmanager create-secret --name aft/apple --secret-string file:///tmp/apple.json
   rm /tmp/apple.json
   ```
3. Set `"appleSignIn": true` in `cdk.json` and `npm run deploy`.

## How sync behaves

- **Last write wins** per record by the client's `updatedAt`. A push older than (or equal to) what's stored is counted as `stale` and not written; the client gets the stored version on its next pull.
- The server stamps every accepted write with `syncedAt` (server time, ms). Pulls return items with `syncedAt > since`, oldest first, up to 500 per page.
- Pulls only return writes that are at least **5 seconds old**. The GSI is eventually consistent and concurrent pushes can land out of order, so this window keeps the cursor from skipping a write that becomes visible a moment later. The cost is that changes reach other devices a few seconds later.
- A page never splits writes that share one `syncedAt`, so the next page's `since` can't skip any of them.

## Costs

Everything is pay-per-use and, for one person, should stay within or near the AWS free tier: Cognito on the Essentials plan, which managed login needs (free up to 10,000 monthly active users at the time of writing; check the [Cognito pricing page](https://aws.amazon.com/cognito/pricing/)), Lambda and API Gateway (a few thousand requests a day), DynamoDB on-demand (pennies), PITR (about $0.20 per GB-month). The only thing that costs more than nothing at zero usage is PITR on a near-empty table, which rounds to zero.

## Updating and removing

- `npm run diff` shows what a deploy would change.
- The user pool and the table have deletion protection and are **retained** if you run `cdk destroy`, so your users and data survive a mistake. To really delete them, turn off deletion protection in the console first, then delete them by hand.
