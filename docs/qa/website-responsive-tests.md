# Website responsive QA

The reusable check runs Microsoft Edge headless through its DevTools protocol. It uses a fresh temporary Edge profile and removes it when the run ends. It does not use Chrome, submit forms, or require an added package.

## Run

Use Node 22 or newer (for the built-in WebSocket API) and Microsoft Edge. Build and start the local website preview in one terminal:

```powershell
corepack pnpm --filter @uokay/website build
corepack pnpm --filter @uokay/website exec vite preview --host 127.0.0.1 --port 4174 --strictPort
```

In another terminal, run the responsive checks:

```powershell
node scripts/qa/test-website-responsive.mjs --base-url http://127.0.0.1:4174 --json-out $env:TEMP\uokay-website-responsive.json
```

The script checks the home, About, Contact, Help, Download, and Account Deletion routes at 320, 375, 768, and 1280 CSS pixels. It asserts there is no document or body horizontal overflow, each route has a main heading and `<main>`, the primary navigation links are present, and the Download page shows its mobile-app availability notice. Standard output and the optional `--json-out` file contain the same machine-readable result.

If Edge is not found in its standard Windows install locations, set `EDGE_PATH` to `msedge.exe`. By default, a missing Edge returns a JSON result with status `skipped` and exit code 0; pass `--require-edge` to make that condition fail in CI.
