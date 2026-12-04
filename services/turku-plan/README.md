# Turku shared-plan save service

A small Node.js 24 Vercel Function. The website stays on GitHub Pages; this service reads and updates one persistent **private Vercel Blob JSON file**, `turku/plan.json`. It does not write to Vercel's temporary local filesystem and uses no database.

## Deployment

The active API is https://ao-batouche-turku-plan.vercel.app/api/plan. Project/storage IDs are in `deployment.json` (no credentials).

## Deploy

1. Create a separate Vercel project for this directory, with no frontend framework and Node.js 24.
2. Create a **private** Vercel Blob store in `arn1` (Stockholm) and connect it to the project. Prefer the normal project connection/OIDC credentials (`BLOB_STORE_ID` plus Vercel-managed `VERCEL_OIDC_TOKEN`). A server-side `BLOB_READ_WRITE_TOKEN` also works if provided by the connection. Never put storage credentials in browser code.
3. Set `ALLOWED_ORIGINS` only if overriding the defaults. It is a comma-separated list of exact origins; defaults are `https://oussamabatouche.com`, `https://www.oussamabatouche.com`, and `https://ao-batouche.github.io`. Add a localhost origin only to a development environment when testing there.
4. Install dependencies with `npm ci`; run `npm test`.
5. Deploy the directory. Point the planner's save endpoint at `https://PROJECT.vercel.app/api/plan`.
6. The first GET creates the plan from bundled `seed-plan.json` only if the blob is absent. Later deploys or reads **never replace existing shared edits**. Update the shared file through the API. Local changes to `seed-plan.json` affect only an entirely new store.

`lib/plan-data.cjs` must be byte-identical to the browser's `assets/turku-weekend/plan-data.js`. It contains the shared validator and field-level diff/apply protocol. Copy the browser module here when deploying changes to that protocol.

Only upload source/config/lockfiles and the seed; exclude `.env*`, `node_modules`, and `.vercel`. `package-lock.json` pins the dependency tree. No infrastructure is created by the source itself.

## API

Every response includes `Cache-Control: private, no-store` and `X-Robots-Tag: noindex, nofollow`.

- **GET `/api/plan`** → `{plan, revision}`. The revision is a Blob ETag; it is also returned in the `ETag` header. An originless GET is allowed for direct inspection. The storage read uses `useCache: false` and brackets the download with strong metadata ETag reads, so recent edits are visible and conditional writes use a consistent revision.
- **PATCH `/api/plan`** with JSON `{baseRevision, changes}` → `{plan, revision, rebased}`. A permitted `Origin` is required. `baseRevision` is the revision from the last successful response.
- **OPTIONS** provides exact-origin CORS for `GET`, `PATCH`, and `Content-Type`.

Changes use this protocol:

```json
{
  "baseRevision": "\"previous-blob-etag\"",
  "changes": [
    {"collection":"packing","action":"upsert","id":"p0","create":false,"value":{"done":true}},
    {"collection":"notes","action":"set","value":"Bring the little bear."}
  ]
}
```

List collections are `itinerary`, `packing`, `restaurants`, `budget`, and `places`. `upsert` merges only supplied fields by stable ID; new entries require `create: true` and a complete item value. `remove` deletes the ID. `order` takes an ID array and retains concurrently added items. `set` updates notes or supplied fields of stay/trip. Invalid or unknown fields fail validation. A partial edit of a concurrently removed item returns 409 instead of resurrecting it.

The service reads the latest plan, applies only the requested fields, validates the result, and conditionally writes it using Blob `ifMatch`. A conflicting write triggers up to three reread/reapply attempts. This preserves other users' different field edits; simultaneous edits to the same field use the last accepted change. Replayed no-op changes do not create an extra version.

The browser should debounce edits, serialize PATCH requests, keep pending changes during transient failures, and retry 409/503 responses appropriately. A failed save must remain visibly unsaved; browser-local drafts are recovery, not proof of a server save.

## Access model and limits

The user explicitly chose **anyone with the unlisted page link can edit**. CORS is a browser origin control, **not authentication**. The endpoint is intentionally shared without login, cookies, or an edit passcode. It can only read/write one fixed validated plan; the client cannot choose a blob path or access storage credentials.

Requests are limited to 1 MB and 2,000 operations; the schema caps each list at 300 items and bounds text, coordinates, URLs and amounts. Upstream errors are not returned or logged, preventing credential details from leaking. Storage failures return a generic retryable 503.

## Validation

`npm test` uses a mocked store and makes no live Blob calls. It covers initial-file races, exact-origin CORS, missing/forged origins, partial-field merging, CAS races, bounded retries, deleted-item conflicts, concurrent ordering, malformed/oversized requests, URL/prototype rejection, idempotent retry, storage failures and the SDK adapter imports. The package is pinned to `@vercel/blob` 2.9.0.
