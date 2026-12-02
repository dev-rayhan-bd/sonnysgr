# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@AGENTS.md

AGENTS.md (imported above) holds the binding engineering rules: no `.populate()`, mandatory `QueryBuilder`, facade/sub-service split, Zod on every endpoint, `sendResponse` envelope, the upload rules, and the 23-module scope limit. This file adds only commands and orientation.

## Commands

```bash
npm run dev          # nodemon + ts-node on src/server.ts
npm run build        # tsc -> dist/
npm start            # node dist/server.js
npx tsc --noEmit     # required type check before finishing any change
npm run docs:lint    # redocly lint src/app/docs/openapi.json
npm run docs:build   # render OpenAPI spec to docs.html
```

- There is no test suite and no lint script. `.eslintrc.json` exists, but nothing in `package.json` runs it.
- `npm run create-module` points to `src/app/create_module_tem.ts`, which does not exist, so the script is broken.
- MongoDB must be a replica set (Atlas or local RS) because services use transactions. Copy `.env.example` to `.env`.
- The interactive API docs are served at `/docs` and `/api/v1/docs` (Redoc over `src/app/docs/openapi.json`). The Postman collection is in `GoSNKR_API_Collection.postman_collection.json`.

## Architecture

**Bootstrap** (`src/server.ts`): connect Mongoose → `seedAdmin()` (`src/app/DB`) → `app.listen` → `initializeSocket(server)` (`src/app/utils/socket.ts`) → start the node-cron jobs (`src/helper/cron.ts`). The cron jobs call facade services directly to expire promotions, holds, offers and sourcing.

**App pipeline** (`src/app.ts`): helmet → mongo-sanitize → **Stripe webhook router at `/api/v1/order-payment/webhook`, mounted before `express.json`** (it needs the raw body, so keep this order) → JSON/urlencoded parsers → CORS → `globalLimiter` on `/api/v1` → `/docs` → `/api/v1` routes → `notFound` → `globalErrorHandler`.

**Routing**: every module router is registered in the `moduleRoutes` array in `src/app/routes/index.ts` under `/api/v1/<path>`. Note that some paths differ from the module folder names: `Pairs` → `/pair`, `Offer` → `/offers`, `ReviewManagement` → `/review`. Dashboard has sub-folders (`Dashboard/auth`, `Dashboard/users`) mounted at `/dashboard` and `/dashboard/users`.

**Module layout** (`src/app/modules/<Name>/`): `<Name>.routes.ts`, `.controller.ts`, `.service.ts`, `.validation.ts`, `.model.ts`, `.interface.ts`. Heavier modules (Order, Chat, Offer, Sourcing, …) add `<Name>FacadeService.ts` plus a `subServices/` folder. Controllers call the facade, and the facade delegates to static sub-service methods. See `Order/OrderFacadeService.ts` for the reference pattern.

**Auth** (`src/app/middleware/auth.ts`):
- `auth(["Retailer"])` or `auth("Buyer", "Reseller")` enforces roles. Passing `false` as the second argument makes the token optional.
- `authorizeUser` accepts any authenticated role.
- `socketAuthMiddleware` authenticates Socket.IO connections.
- The JWT payload type is `IJwtPayload` (`src/interface/jwt.interface.ts`). Roles are `Buyer`, `Retailer`, `Reseller` and `Admin`.

**Real-time**: each socket joins a room named after its `profileId`/`userId`, so you emit to a user with `io.to(userId)`. Chat events (`join_chat`, `typing`, …) are registered in `modules/Chat/Chat.socket.ts`.

**Media**: `src/helper/cloudStorage.ts` is the storage adapter. It uploads to Cloudinary by default and switches to S3 when the AWS env vars are set (`isAwsS3Configured()`). It returns `ICloudUploadResult`. Routes take files through `src/app/middleware/multerMiddleware.ts`.

**Query builders** (`src/app/builder/`): use `QueryBuilder.ts` for `Model.find()` chains and `AggregationBuilder.ts` when a list needs `$lookup` joins. AggregationBuilder is the "aggregation equivalent" that AGENTS.md §5 refers to.

**Shared constants**: the enums for statuses, types and roles live in `src/utilities/enum.ts`.

## Environment Variables

Copy `.env.example` to `.env`. Key groups:

| Group | Required vars |
|---|---|
| Core | `PORT`, `DATABASE_URL` (must be a replica set URI), `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` |
| Cloudinary | `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET` |
| AWS S3 (optional) | `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_BUCKET_NAME` — when set, storage switches from Cloudinary to S3 automatically |
| Stripe | `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` |
| Email | `SMTP_HOST`, `SMTP_PORT`, `SMTP_MAIL`, `SMTP_PASSWORD` |
| Google/Apple auth | `GOOGLE_CLIENT_ID`, `APPLE_BUNDLE_ID` |

Firebase credentials are **not** in `.env.example`. They are read from one of three sources in priority order:
1. `FIREBASE_SERVICE_ACCOUNT` env var — the full service account JSON as an inline string (best for hosted environments).
2. `FIREBASE_SERVICE_ACCOUNT_PATH` env var — absolute or relative path to a JSON file.
3. `firebase-admin-config.json` in the project root — the local dev default (already in `.gitignore`).

Push is optional: if no credential is found the server starts normally and logs `🔕 Push notifications disabled`.

## Firebase Push Notifications

The push system lives in two files:
- `src/config/firebase.ts` — initialises Firebase Admin and exports `getFirebaseMessaging(): Messaging | null`.
- `src/helper/push.ts` — `sendPushToUsers(userIds, payload)` looks up device tokens from `DeviceToken` model, batches FCM sends (max 500 per call), and cleans up dead tokens automatically.

**Local dev setup**: download the service account JSON from [Firebase Console → Project Settings → Service accounts → Generate new private key](https://console.firebase.google.com) and save it as `firebase-admin-config.json` at the project root. It is git-ignored.

**Device token registration**: `POST /api/v1/notification/register-device` calls `push.registerDeviceToken`. Tokens are stored in `Notification/DeviceToken.model.ts`.

## TypeScript notes

`tsconfig.json` uses `"module": "commonjs"` without an explicit `moduleResolution`, which defaults to `"node"`. This mode does **not** honour the `exports` map in `firebase-admin`, so subpath imports like `firebase-admin/messaging` resolve to `any` and trigger `noImplicitAny` errors. Fix by adding `"moduleResolution": "node16"` (or `"bundler"`) to `tsconfig.json` if you see TS errors from `src/config/firebase.ts` or `src/helper/push.ts`.

## Cron jobs (`src/helper/cron.ts`)

Nine background jobs run on startup via `runCronJobEverydatAtNight()`:

| Schedule | Job |
|---|---|
| every 10 min (offset 0) | Activate pending promotions |
| every 10 min (offset 5) | Expire ended promotions |
| every 5 min | Release expired inventory holds and restore stock |
| every 10 min | Expire pending/countered offers past validity window |
| every 15 min | Expire accepted offers past 24 h in-store drop-off window |
| every 1 h | Expire overdue community sourcing requests |
| every 10 min (offset 2) | Reconcile Stripe checkouts whose webhook never arrived |
| every 15 min (offset 7) | Retry refunds not yet confirmed by Stripe |
| every 5 min (offset 4) | Send scheduled drop reminder notifications |

## Gotchas: duplicate helper locations

The code has parallel helper trees, so match the import that existing modules use:
- **Module code**: `sendResponse` and `catchasync` come from `src/utilities/` (lowercase `catchasync`). Nearly all controllers import them from there.
- **Middleware and socket internals**: `src/app/utils/` (`catchAsync.ts`, `sendResponse.ts`, `socket.ts`).
- **Config**: there are two config dirs, `src/app/config/index.ts` (the main one) and `src/config/` (Stripe, S3, Mongo clients).
- **Multer**: both `src/helper/multer*.ts` and `src/app/middleware/multer*.ts` exist. New routes should use `src/app/middleware/multerMiddleware.ts`.
- **Legacy `.populate()`**: about 29 files under `src/` still call `.populate()`, even though AGENTS.md bans it. Do not copy them as a pattern. Write new or rewritten queries with aggregation.
