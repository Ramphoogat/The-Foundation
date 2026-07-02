# File || Change

## 2026-06-27 — About ME and developer release history

| File | Change |
| --- | --- |
| `packages/shared/src/index.ts` | Added `AboutInfo`, `DeveloperRelease`, `GitHubProjectStats`, and `GitHubContributor` API contract types. |
| `server/src/about.ts` | Added creator metadata, the read-only developer changelog, configurable GitHub repository source, cached live repository statistics, and contributor activity. |
| `server/src/index.ts` | Added `GET /api/about`; user snapshot/version routes are unchanged. |
| `ui/src/api.ts` | Added the typed `api.about()` client. |
| `ui/src/views/Settings.tsx` | Added the **About ME** tab, creator profile, GitHub contribution panel, developer release timeline, and tab scroll reset. |
| `ui/src/styles.css` | Added responsive About ME cards, statistics, contributor, and changelog layouts. |
| `design-qa.md` | Recorded desktop and compact-desktop visual verification for the new Settings tab. |

### System boundary

The developer release history is static application metadata maintained in `server/src/about.ts`. It does not read from or write to the user-facing **Version Control** snapshot store.

## Earlier custom-provider changes

# packages/shared/src/index.ts	|| ProviderKind widened to string & {} so custom slugs type-check; ProviderPublic.kind → string; added isCustom?: boolean

# server/src/providers/catalog.ts	|| Added customCache map; registerCustomProvider / unregisterCustomProvider; widened PROVIDER_LABELS/DEFAULT_BASE_URLS to Record<string, string>; allModels() and modelsForProvider() now include custom entries

# server/src/db.ts	|| StoredCustomProvider interface; customProviders[] in the store; listCustomProviders, getCustomProvider, upsertCustomProvider, deleteCustomProvider CRUD methods

# server/src/settings.ts	|| ALL_PROVIDERS exported; publicProviders() merges built-in + custom; bootstrap() re-hydrates custom providers into the runtime cache on server start

# server/src/index.ts	|| POST /api/providers — creates a custom provider; DELETE /api/providers/:kind — deletes it (guarded against built-ins)

# ui/src/api.ts	|| createProvider() and deleteCustomProvider()

# ui/src/views/Settings.tsx	|| Providers component has the Add Provider button + modal state; custom ProviderRows get a Delete Provider button; AddProviderModal handles name/slug/baseURL/key/models form

