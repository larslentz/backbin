# Backbin on Replit

Backbin is a standalone, client-only React + Vite audio-aging PWA. Keep the existing structure and browser-only audio processing. No backend, database, or API secrets are required.

## Run

- Runtime: Node.js 22, pnpm 10.
- Install dependencies: `pnpm install --frozen-lockfile`.
- Click **Run** to start the `Start application` workflow, or run `pnpm dev`.
- Vite serves on `0.0.0.0:5000` and accepts Replit's proxied preview hosts.
- `.npmrc` disables pnpm's automatic version download because it recursively invokes itself in this environment. Use the pnpm 10 supplied by the Node.js module; retain the repository's package-manager declaration for other environments.

## Checks

- `pnpm typecheck`
- `pnpm test`
- `pnpm build`

The production build goes to `dist/`. Offline PWA support is enabled in production builds, not the development server.

## GitHub Pages publishing

The user requires automatic publishing on pushes from Replit, with no manual workflow runs. Push to `main`; `.github/workflows/pages.yml` runs checks, builds with the repository base path, and publishes after success. Keep this automatic behavior. GitHub Pages must use **GitHub Actions** as its source. See README.md.
