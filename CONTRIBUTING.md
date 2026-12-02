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
npm test -w services/shell-server
```

Where things live:

- `services/backend`: the API, the agent orchestration kernel, skill catalog, sandbox control, and persistence (PostgreSQL with Drizzle).
- `services/frontend`: the web application.
- `services/sandbox`: the reproducible 55-tool image the agent's tools run in, plus its smoke test suite.
- `services/shell-server`: the private-runner WebSocket bridge embedded in the sandbox image.
- `packages/contracts`: shared domain types.
- `packages/design-tokens`: shared UI components, brand assets, and styles.

Keep fixtures synthetic and credentials out of the tree, and never commit a `.env` file.
