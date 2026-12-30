# Coolify preparation

This is a release plan. No resource, domain, image or deployment is provisioned. Local development uses npm alone. The existing [frontend deployment notes](../../frontend/docs/DEPLOYMENT.md) contain the static-server example and rollback checklist.

## Frontend boundary

Pin Node.js 26.15.1 LTS and npm 11.21.3 explicitly in the build environment and verify both versions in the job log. The root `.nvmrc` may be outside the selected build context.

Use the repository with application base `/frontend`. Install with `npm ci` and build with `npm run build`. The artifact is `frontend/dist/` from the repository root. With the frontend base selected, use publish directory `/dist`, SPA mode and the generated static server port 80 for the Nixpacks option. Review the [Coolify Nixpacks guide](https://coolify.io/docs/applications/builds/nixpacks/deploy) for the installed release. Keep preview servers local.

- Serve the app at the origin root over HTTPS with a valid certificate. Send browser history routes such as `/products` to `index.html`. Missing assets should return a file error. Revalidate `/sw.js` and `/index.html` on update. Fingerprinted assets can be cached long-term.
- Route `/api/` to Django before the SPA fallback. Until the service exists, return an explicit API error. Never return login HTML as a successful API response. Exclude private API data from static, proxy and service worker caching.
- Use the existing public [frontend configuration](../../frontend/README.md#configuration) during the build. Rebuild when it changes. Keep `VITE_API_BASE_URL=/api/v1` for a same-origin proxy. Leave mock authentication and simulated hardware disabled. [Vite's environment guide](https://vite.dev/guide/env-and-mode) explains client exposure.
- Test direct navigation, sign-in and expiry, browser reload, manifest and worker MIME types, offline shell startup, pending work after upgrade and rollback. Never switch a live terminal's origin until unsynchronized work has been reconciled.

## Proposed future services

The [Phase 13 Coolify design](COOLIFY_DESIGN.md) covers private networking, capacity, health checks, release order, recovery and rollback. See the [proposed environment template](BACKEND_ENVIRONMENT.md) for server variables.

Run Django and DRF as the web process of a single Python application. Use the same application release for Celery workers. Run a single scheduler only when periodic jobs exist. Keep PostgreSQL and Redis on private service networks. PostgreSQL holds durable business state. Redis can support the task broker and bounded caches. Isolate environment secrets per service. Separate migrations, health checks, backup restoration and worker readiness from frontend builds.

Review [Django's deployment checklist](https://docs.djangoproject.com/en/stable/howto/deployment/checklist/) before an authorized release. Validate host and proxy configuration, session cookies, CSRF protection and HTTPS behavior in staging. The [hardware bridge](HARDWARE_BRIDGE.md) belongs on each participating terminal. It has no public deployment endpoint.
