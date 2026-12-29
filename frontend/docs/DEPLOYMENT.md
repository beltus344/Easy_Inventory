# Easy Inventory deployment preparation

No deployment has been performed. Production builds have no demo login. Provision the Django endpoints in [API contracts](API_CONTRACTS.md) before exposing an operational instance. The static shell can be tested independently.

## Validate the release

Use the frontend directory. Run npm ci, npm run check and npm run e2e. The production artifact is dist/. Serve at the origin root. Use npm run preview for local smoke checks only.

## Coolify configuration

Follow the [Coolify Nixpacks deployment guide](https://coolify.io/docs/applications/builds/nixpacks/deploy) for your installed version. Create a Git-based application when authorized. Disable automatic deployments until review is complete.

|Setting|Value|
|---|---|
|Builder|Nixpacks with static output|
|Base directory|/frontend for the parent repository or / when this project is the repository root|
|Node|26.15.1 LTS, verify the selected runtime and bundled npm in build logs|
|Install|npm ci|
|Build|npm run build|
|Publish directory|/dist relative to the configured project base|
|Site type|SPA with index.html fallback|
|Internal static service port|80|

Use the VPS domain with HTTPS and a valid certificate. Configure the variables in .env.production as public build-time values. Leave mock API and hardware simulation false. Set VITE_API_BASE_URL=/api/v1 and route that path to Django ahead of static routing, or configure a separate HTTPS API origin ending in /api/v1. Rebuild after a VITE_ change. Prefer same-origin cookie sessions. A separate origin needs credentialed CORS, trusted origins, compatible cookie scope and CSRF handling.

For a custom Nginx configuration preserve Coolify's generated root and server settings. The essential SPA rule is shown below. Use a separate upstream route for /api/ before the fallback. The example returns 503 until an API route exists.

```nginx
location ^~ /api/ { return 503; }
location /assets/ { try_files $uri =404; add_header Cache-Control "public, max-age=31536000, immutable"; }
location = /sw.js { add_header Cache-Control "no-cache"; try_files $uri =404; }
location = /index.html { add_header Cache-Control "no-cache"; }
location / { try_files $uri $uri/ /index.html; }
```

## Acceptance and rollback

Verify the manifest, icons, HTTPS, JavaScript MIME type for sw.js, direct navigation to /products, login and logout, role denials, and authenticated API responses. Verify the worker caches static assets only. After one online load, disconnect and reload to check the login shell. For offline sales test disconnecting during a signed-in open shift and confirm exactly one server acknowledgment per UUID on reconnect.

Retain the previous static artifact and backend contract. Roll back as a compatible pair. Never delete browser databases to clear an update failure. Before changing the origin, schema, server or terminal profile reconcile pending local sales and verify backup policy. Future Dexie schema changes require incremental migration and tests against pending transactions.
