# NextStep

Read README.md for the code map, runtime, and test commands. The app uses the DeepSpace SDK on Cloudflare Workers. Consult the official SDK docs and inspect the installed package and CLI catalog before changing platform interfaces.

- Run `npm test` for TypeScript, unit tests, and the isolated browser/Worker suite. Install Chromium with `npx playwright install chromium` or set `CHROMIUM_PATH` to a system Chromium.
- Use `npm run demo:local` for the fictional dashboard and `npm run build:local` for a build using the local-only fixture configuration.
- Never expose the scoped record tools or the owner-billed integration proxy directly to browsers. The worker chooses a private account room from the verified JWT subject. Keep client-side record writes disabled.
- Register production deployments with the intended owner’s signed-in DeepSpace account. Keep fixture configuration, local credentials, and build output out of Git.
