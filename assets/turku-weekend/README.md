# Temporary Turku weekend planner

The unlisted page is `/shared/turku-family-weekend/`. Keep its `sitemap: false`, `nav: false`, `noindex, nofollow` and OSM `referrerPolicy: 'strict-origin'` settings. Remove the page, this asset directory and its separate save service when no longer needed.

## Automatic shared saving

The website stays on GitHub Pages. `settings.json` points `apiUrl` to a separate Vercel Function. The Function writes one persistent private Vercel Blob JSON file, `turku/plan.json`. **There is no database and no export/import workflow.** Anyone with the unlisted page link can edit, as requested. Browser code never receives storage credentials.

All list edits, order changes, checkmarks, food confirmations, amounts, accommodation details and notes save automatically. The header shows **Saved for everyone** only after the server confirms the write. Changes are refreshed from the server every 15 seconds and when returning to the page. A device-local draft preserves pending changes during a failed request; it is not proof of a server save.

Writes contain only the fields changed by that user. The server validates the merged file and uses ETag conditional writes with bounded retries to preserve other users' different field edits. Concurrent edits to the same field use the last accepted change. Undo reverses the local action without restoring an old copy over other users' work.

Deployment code and configuration are in `services/turku-plan/` (excluded from Jekyll). Connect a private Blob store to that Vercel project, deploy the API, and set `settings.json` to its `/api/plan` URL. If `apiUrl` is empty, the page explicitly says shared saving is pending and retains device drafts; it does not claim that a server file was saved.

## JSON data

`plan.json` is the starting plan and the source for the service's initial seed. The live shared plan is the JSON file in Vercel Blob. Redeploying or changing the seed never overwrites existing shared edits. “Restore the original plan” requires confirmation and saves the restored plan for everyone.

Schema version 2 contains `trip`, `stay`, `itinerary`, `packing`, `restaurants`, `budget`, `places` and `notes`. The weekend dates are fixed to 5–6 December 2026. Every list entry has a stable unique `id` using letters, numbers, underscores or hyphens. Lists allow up to 300 items. Website links must be HTTP(S), or empty. Place coordinates are both numbers or both `null`. Text is rendered as text, never as HTML.

`plan-data.js` contains validation and field-level diff/merge logic; `services/turku-plan/lib/plan-data.cjs` must remain byte-identical. The previous device-only v1/v2 progress is brought along only while the shared file still matches the original defaults, so an old browser cannot overwrite newer shared edits.

## Production assets

Keep `assets/turku-weekend/*` in the Jekyll minifier exclusion list. The minifier rewrites CSS custom-property names inside calculations (for example `--visible-top`), which moves Safari dialogs outside the viewport. Production builds must preserve these assets byte-for-byte; the rest of the site keeps its existing minification.

## iPhone behavior

Touch controls have 44px targets, and editable controls use at least 16px text. Safe-area insets protect the notch and home indicator. Dialogs lock background scrolling and use the visual viewport to keep action buttons above the keyboard while fields scroll. On touch devices map gestures start off; “Move + zoom map” enables them temporarily. Directions and zoom buttons remain available. Landscape layouts and large editable content are supported.

Checks use Playwright WebKit iPhone profiles, including SE, SE (3rd gen), 13 Mini, 14, 15 Pro and 16 Pro Max in portrait/landscape. Desktop WebKit does not reproduce the native iOS keyboard/device chrome; reduced viewports test the available-height layout.

## Sources and photos

Official opening hours, holiday exceptions and admission figures were checked on 4 December 2026; links are in the page. Restaurant halal status and accommodation arrangements remain unconfirmed until checked directly. Photos are historical, not live event images. All are credited in the page and `photo-credits.json`, with their respective CC BY-SA licenses. Files are resized from Commons originals; CSS crops them to fit the layout.
