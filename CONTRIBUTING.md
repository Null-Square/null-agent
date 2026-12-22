# Contributing to Null AI

You need Node.js 22.18 or later and Docker.

```sh
npm ci
npm run dev
```

`npm run dev` starts Postgres, storage, and the sealed sandbox gateway in Docker, building the sandbox image on first run. It then migrates and seeds the database and runs the backend and frontend on this computer. The agent's sandboxes join the same sealed network as under `docker compose`. Open the link the backend prints (run `npm run link` to print it again).

Before opening a pull request:

```sh
npm run typecheck
npm run lint
npm test
```

The backend's full test suite (`npm test`) includes integration tests that require the dev database running (`docker compose --profile dev up -d dev-ports`). To run unit tests only:

```sh
npm run test:unit -w services/backend
npm run test:frontend
```

Where things live:

- `services/backend`: the API, the agent orchestration kernel, skill catalog, sandbox control, and persistence (PostgreSQL with Drizzle).
- `services/frontend`: the web application.
- `services/sandbox`: the reproducible 55-tool image the agent's tools run in, plus its smoke test suite.
- `packages/contracts`: shared domain types.
- `packages/design-tokens`: shared UI components, brand assets, and styles.

Keep fixtures synthetic and credentials out of the tree, and never commit a `.env` file.

## The license of your contribution

Null AI is under the [Functional Source License](LICENSE) (FSL-1.1-ALv2). By sending a contribution you put it under the same license, and you allow NullSquare, Inc. to offer it under other terms too, as part of Null AI. Send only work you may pass on this way. If it contains material of others, say so in the pull request, so that it can be named in [NOTICE](NOTICE).

## Releasing

1. Set the version everywhere at once: `npm version 3.2.1 --workspaces --include-workspace-root --no-git-tag-version`, and move the CHANGELOG's Unreleased section under it.
2. Merge to `main`, then tag it: `git tag -a v3.2.1 -m "Null AI 3.2.1"` and `git push origin v3.2.1`.
3. The Release workflow builds and pushes `ghcr.io/null-square/null-ai-server` (the backend) and `null-ai-app` for that version, then publishes the `null-ai` CLI to npm when the repository has an `NPM_TOKEN` secret.

Packages pushed from this public repository start public. If one shows as private in the organization's package settings, make it public, or `npx null-ai` cannot pull it. Never push to `null-ai-backend` or the other `null-ai-*` packages of the private platform.
