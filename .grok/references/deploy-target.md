# Build & deploy target

Production is a Hostinger Node.js website. `npm run build` must succeed and
emit `.output/server/index.mjs` from Nitro's `node-server` preset. Code that
works under `npm run dev` but breaks that production build is a bug.
Watch for dev-only deps, server-only Node APIs run at import time, runtime
filesystem writes, and hard-coded ports / hosts / secrets.

Hostinger installs production dependencies and runs `npm run build`. Anything
the production build imports — Vite plugins, PostCSS/Tailwind plugins, type-only
packages a `vite.config` imports — must be in `dependencies`. Only lint, format
and test tooling belongs in `devDependencies`.

## A passing `npm run build` does not mean the deployed app renders

The most common blank-deploy failure is
`Failed to load module script … MIME type "text/html"`: the built `index.html`
requests JS assets that 404 in prod, so the server returns the HTML fallback
(wrong MIME) and the page is blank. Fix the asset base path / build output so
`/assets/*` resolve, and ensure the SPA/SSR fallback doesn't shadow real asset
requests — then re-verify the served build renders.

If you edited source after kicking off the build, re-run `npm run build` first,
then `npm run preview:restart` — it frees `:8081` before serving, so you never
smoke the previous build's output.

## What `vite.config.ts` already does

The workspace ships a ready `vite.config.ts` and `tsconfig.json` — don't
recreate them, and don't import a vendored `vite-tanstack-config` preset. The
config:

- binds the dev port `0.0.0.0:8080`;
- pins `vite preview` to loopback `127.0.0.1:8081`, so the built output can
  never be picked up as the user's live preview;
- gates `nitro({ preset: "node-server" })` on `command === "build" || isPreview`, so
  it never runs in dev — left on in dev, nitro opens a second dev-server port,
  which breaks the single-port 8080 live preview — but still serves the built
  output under `vite preview`. Hostinger starts `.output/server/index.mjs`.
  Keep the `/**` isolation headers: Whisper's wasm build needs them, and
  `vercel.json` does not apply on Hostinger;
- mounts `grokPwaPlugin()`.

If you edit it, preserve both port contracts, the build/preview-gated nitro
plugin **including its `serverDir: "./server"` option** (without it the deployed
app loses the Home Screen install page), and `grokPwaPlugin()`.
