# Deployment

## Where commands run

This repo is a **fragment** of the server-wide compose project. `my_network` and the
shared anchors exist only in `~/containers/compose.yml`, which `include:`s this
repo's `docker-compose.prod.yml`. Running compose against the fragment alone fails
with "service refers to undefined network my_network".

Always prefix compose commands with `cd ~/containers`:

```bash
cd ~/containers
docker compose config -q                            # validate merged config
docker compose --progress=plain build transcribe    # build transcribe:prod
docker compose up -d --force-recreate transcribe    # deploy
docker exec nginx nginx -t && docker exec nginx nginx -s reload
uv run --project ~/SCRIPTS/py_amr -m waf.purge_cache --host transcribe.amruta.org
```

Reload nginx whenever the container was recreated. Prefer validate + reload over
`docker restart nginx` — a restart drops all sites and hides config errors until the
next request.

## Container facts

- Image `transcribe:prod`, built locally (`pull_policy: never`), so DIUN is disabled
  for it via a label. Its base image is watched separately (see below).
- Both stages use `oven/bun:1.5.0-alpine`. The runtime stage copies only `dist/`,
  `dist-server/` and `package.json` from the build stage — nothing is installed at
  runtime. The image has no `node_modules`, no Node and no npm (the base image's
  `node -> bun` symlink is removed in the Dockerfile). A built image is ~117 MB;
  an idle container uses under 10 MiB.
- The server is `Bun.serve` with no Express. It serves `GET`/`HEAD` only
  (`405` otherwise). `/assets/*` is immutable for one year; `/locales/*`, the
  shell and all other files are `no-cache`. A missing file-like path (last
  segment has a dot) is `404`; an extension-less path returns the shell; unknown
  `/api/*` is `404` JSON.
- Service name and container name: `transcribe`.
- Pinned at `192.168.1.110` on `my_network`; nginx caches upstream IPs at config load,
  so the address must not drift.
- The container listens on `3000` (`EXPOSE`, `PORT` default in `src/server/index.ts`).
  There is **no `docker-compose.yml`** here and no published host port — nginx
  terminates and proxies, config in
  `~/containers/nginx/sites/transcribe.amruta.org.conf`.
- `env_file: .env` is required at runtime (SSO salt).
- The image healthcheck runs `bun -e` and probes `/health`; it needs no curl/wget.

## After deploying

VitePWA precaches JS bundles, so returning users keep the old build until the service
worker updates. Tell testers to hard-refresh (Ctrl+Shift+R) or unregister the service
worker when verifying a deploy.

Check the container became healthy:

```bash
docker inspect --format '{{.State.Health.Status}}' transcribe   # expect: healthy
```

## Rollback

The image is built locally, so rollback is a re-tag plus a recreate. Tag the
currently deployed image before swapping, and keep the previous tag around until
the new deploy has been verified.

```bash
# 1. Build and smoke the new image under its own tag (production untouched).
docker build -t transcribe:ticket-31 .
docker run -d --name transcribe-smoke -p 127.0.0.1:4181:3000 \
  -e SKIP_SSO=true transcribe:ticket-31
curl -fsS http://127.0.0.1:4181/health
docker rm -f transcribe-smoke

# 2. Promote it, keeping the previous image for rollback.
docker tag transcribe:prod transcribe:previous
docker tag transcribe:ticket-31 transcribe:prod
cd ~/containers
docker compose up -d --force-recreate transcribe
docker exec nginx nginx -t && docker exec nginx nginx -s reload
uv run --project ~/SCRIPTS/py_amr -m waf.purge_cache --host transcribe.amruta.org
```

If the new image is bad, the exact rollback command is:

```bash
docker tag transcribe:previous transcribe:prod
cd ~/containers
docker compose up -d --force-recreate transcribe
docker exec nginx nginx -t && docker exec nginx nginx -s reload
uv run --project ~/SCRIPTS/py_amr -m waf.purge_cache --host transcribe.amruta.org
```

If no `transcribe:previous` tag exists yet, re-tag the known-good image (for
example `transcribe:ticket-29`) as `transcribe:prod` instead. Verify with
`curl -fsS http://127.0.0.1:3000/health` from inside the network or
`docker inspect --format '{{.State.Health.Status}}' transcribe`.

## Dependabot (monthly)

`.github/dependabot.yml` opens PRs **monthly** for three ecosystems:

- **bun** — patch and minor grouped into one PR; majors separate.
- **docker** — the pinned `oven/bun:<version>-alpine` tag.
- **github-actions** — one grouped PR for all actions; keeps `actions/checkout`, `actions/setup-node` and `docker/login-action` in `.github/workflows/ci.yml` current.

Action majors should be merged promptly rather than left open. Dependabot PRs use the
repository's **Dependabot secrets** `DOCKERHUB_USERNAME` and `DOCKERHUB_TOKEN` (same
values as the Actions secrets): Actions secrets are not exposed to
Dependabot-triggered workflows, so without the Dependabot copies
`docker/login-action` fails with `Username and password required`.

CI lints, tests, builds the app, runs e2e and runs `docker build` on every PR, so a
green PR is safe to merge.

After merging:

```bash
git pull origin main
nvm use && bun install --frozen-lockfile
cd ~/containers
docker compose --progress=plain build transcribe
docker compose up -d --force-recreate transcribe
docker exec nginx nginx -t && docker exec nginx nginx -s reload
uv run --project ~/SCRIPTS/py_amr -m waf.purge_cache --host transcribe.amruta.org
```

## Runtime pins

These move together; CI reads `.nvmrc`, so a mismatch surfaces as a confusing build
failure rather than a clear error.

| File                              | Value                        | Changes when                            |
| --------------------------------- | ---------------------------- | --------------------------------------- |
| `.nvmrc`                          | `26.15.1` (also CI's source) | every Node bump                         |
| `package.json` → `engines.node`   | `>=26`                       | major only                              |
| `package.json` → `packageManager` | `bun@1.5.0`                  | every Bun bump                          |
| `Dockerfile` → both `FROM` lines  | `oven/bun:1.5.0-alpine`      | every Bun bump                          |
| `.github/workflows/ci.yml`        | `bun-version: 1.5.0`         | every Bun bump                          |
| `package.json` → `@types/bun`     | `^1.5.0`                     | every Bun bump                          |
| `package.json` → `@types/node`    | `^26.6.6`                    | major only (patch/minor via Dependabot) |

Node remains a host requirement for Playwright and Vite, and for `bun run` to
execute those tools. The production image ships Bun only. Outside the
repo, the host's nvm `default` alias must match `.nvmrc`: `.nvmrc` drives CI, nvm
drives local tests. Bump it in the same pass —
`nvm install <ver> && nvm use && nvm alias default <ver>` (an install alone does not
move the `default` alias when one already exists). nvm is the only Node on the host
since 2026-12-01. Cross-stack rationale: `~/containers/docs/agents/diun.md`.

## Two signals, two actions

**Dependabot PR (docker ecosystem)** — the tag string changed. Merge, then run the
post-merge workflow above.

**DIUN notification for `oven/bun:1-alpine`** — the floating tag's digest changed.
That can mean a new Bun release _or_ an upstream rebuild of the same version (Alpine
patch). Check which:

```bash
curl -s "https://hub.docker.com/v2/repositories/oven/bun/tags?page_size=100&name=1." \
  | python3 -c "import sys,json;print('\n'.join(t['name'] for t in json.load(sys.stdin)['results']))"
```

- **Newer version exists** → bump the pins above and regenerate `bun.lock` if the
  Bun major changes, merge, deploy.
- **Same version** → no file changes and nothing to commit; just rebuild so the image
  picks up the refreshed base:

```bash
cd ~/containers
docker compose --progress=plain build --pull transcribe   # --pull is required
docker compose up -d --force-recreate transcribe
docker exec nginx nginx -t && docker exec nginx nginx -s reload
uv run --project ~/SCRIPTS/py_amr -m waf.purge_cache --host transcribe.amruta.org
```

Without `--pull`, BuildKit reuses the cached base digest and still reports success.
Verify the base actually moved before deploying:

```bash
docker history --format '{{.CreatedBy}}' transcribe:prod | grep -o 'alpine-minirootfs-[0-9.]*-aarch64'
docker run --rm --entrypoint bun transcribe:prod -v       # expect the pinned Bun
```

## Bun upgrade (e.g. 1.4 → 1.5)

Bump `packageManager` and both `Dockerfile` `FROM` lines together, then
`bun install --ignore-scripts` to refresh `bun.lock`, run the gates and deploy. DIUN
watches the floating `oven/bun:1-alpine` tag, so patch/minor upgrades need no
outside-repo change.

## Node major upgrade (e.g. 26 → 28)

Node still runs local tests and tooling, so update `.nvmrc`, `engines.node` and
`@types/node`, and the host nvm default. Separately, `~/containers/diun/custom-images.yml`
still watches `node:26-alpine` for the other stacks; keep that entry current or DIUN
keeps watching an EOL tag and silently stops reporting for them.

```bash
cd ~/containers/diun && git pull
sed -i 's/node:26-alpine/node:28-alpine/' custom-images.yml
git commit -am 'chore: watch node:28-alpine' && git push
cd ~/containers && docker compose up -d diun
```

Node majors land roughly every 6 months. Patch/minor bumps never touch
`custom-images.yml`.
