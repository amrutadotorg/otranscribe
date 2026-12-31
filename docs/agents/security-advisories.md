# Security advisories and accepted risks

`package.json` → `overrides` is the source of truth for pinned transitive versions.
These notes explain the non-obvious ones so nobody "cleans them up".

After any `package.json` change: `bun audit`, then check this file before acting on a
finding.

## Resolved: `glob` ignore-pattern bypasses (2026-12-31)

Advisories GHSA-c2rc-mfgr-7g6v, GHSA-hp5p-9wvv-f553 and GHSA-ph72-6qx5-m2gq
cover `glob` through 15.0.13 (ignore patterns silently bypassed / leaking
children under unusual `root` paths). `overrides.glob` was raised from the exact
`14.0.7` pin to exact `15.0.20` (`bun.lock` updated, `bun audit` clean; build +
full gate suite pass). Same consumer as below: `workbox-build` → `vite-plugin-pwa`.

## Resolved: `minimatch` DoS (CVE-2026-118764, 2026-10-31)

[minimatch <11.0.1](https://github.com/advisories/GHSA-g3hv-75wg-m249) amplifies
attacker-supplied glob patterns quadratically when `optimizationLevel >= 2`. All
dependents still declare `minimatch: ^10`, so an automated audit fix cannot resolve
it.

```json
"overrides": {
  "minimatch": "^11.0.3",
  "glob": "^14.0.3"
}
```

`glob` is overridden because it carried its own advisory
([GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4)) and 14.0.3
is the version requiring `minimatch ^11`. The chain is dev/build-time only and the
full gate suite passes with it.

**Revisit** when `workbox-build` stops pinning `minimatch ^10`; drop the
override then. After replacing ESLint with `bun lint`, this workbox-build chain
is the only remaining consumer of the override.

A second `minimatch` advisory — superlinear compile-time CPU DoS in `mergeRows`
(11.0.0–11.0.24) — surfaced in the 2026-12-30 audit. The exact override pin was
raised from `11.0.10` to `11.0.31` (`bun.lock` updated, `bun audit` clean).

## Accepted risk: `deepmerge` prototype-poisoning guard bypass (2026-10-28)

- [GHSA-gcqx-w48m-w2h4](https://github.com/advisories/GHSA-gcqx-w48m-w2h4)
  (CVE-2026-93753), `deepmerge >=4.2.0 <=4.3.1`, **no patched version**, scored
  Low (2.7).
- Chain: `deepmerge` → `@rollup/plugin-node-resolve` → `workbox-build` →
  `vite-plugin-pwa`.
- Upstream declined to fix ([#273](https://github.com/TehShrike/deepmerge/issues/273),
  closed). `bun audit fix --latest` only offers a breaking downgrade to
  `vite-plugin-pwa@0.2.1`.
- Reachability: build-time only. Workbox merges local plugin options during
  `vite build`; no untrusted request data reaches `mergeObject()`.

**Revisit** if `deepmerge` ships a release above 4.3.1 or the advisory is withdrawn.

## Resolved: Brotli decoder RCE (CVE-2026-111497, "Node2Shell", 2026-10-28)

Node.js bundled a vulnerable Brotli decoder (OOB write → potential RCE) through
24.22.0, fixed in 24.22.1. The container runtime is Bun
(`oven/bun:1.5.0-alpine`, JavaScriptCore), so the Node decoder is not in the
image at all (the base image's `node` symlink is removed in the Dockerfile); the
host Node used for tests and tooling is 26.15.1, well past the fix.

Residual exposure: outbound `fetch()` of Brotli-compressed responses (Google Input
Tools). The Bun server serves `GET`/`HEAD` only and never parses a request body,
so request-body decompression is not reachable. No Python `brotli`/`brotlicffi` is
used.

**If you add request-body parsing**, re-read this section before merging.

## Other overrides

`package.json` also pins `brace-expansion`, `ejs`, `fast-uri`, `postcss`,
`serialize-javascript` and `zod`. Treat the file as authoritative; do not remove
an override without checking why it was added (see `git log -p -- package.json`).
The entries that drifted under Bun (`brace-expansion`, `serialize-javascript`,
`minimatch`, `glob`) are pinned to exact versions so `bun.lock` matches the
versions previously resolved. `undici` is no longer overridden: jsdom 31
requires `^8.14.1`, which resolves to the patched 8.x line.
