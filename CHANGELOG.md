# Changelog

All notable changes to Null AI are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Archive a scope, and restore it later. Archiving stops its running assessments, switches its automations off and keeps everything it found.
- Automations can also start when something happens: a new asset or risk, a risk that changes its status, or an assessment that finishes.
- Schedules run on the clock of the time zone you choose.

### Changed
- Assessments, recordings and conversations are kept until you delete them. The old limits (30 days for recordings, 14 for conversations) are off unless you set them.
- An automation that could not start says why, on its page and once in the inbox, and when it tries again.
- An automation waits for the assessment it started before. It answers only to events in its own scope, and never to an assessment that an event started.
- Known services of an asset are read again only while its scope is in use and its target is verified.
- The app works on every window size, waits for its server instead of claiming that access is restricted, and asks before it stops or deletes something.
- An error says what did not happen and why, in the app and in the API. Before, many said "Something went wrong", or nothing at all.
- API: a malformed id answers 404 and a value that cannot be used 400, instead of 500. A chat without a connected model answers 409 `llm.not_connected`.
- API: `DELETE /api/app/scopes/{id}` archives and answers 200 with what it stopped. `POST /api/app/scopes/{id}/restore` undoes it, and `GET /api/app/scopes?include=archived` lists archived scopes too. `PUT` no longer takes a `status`.
- The README's quick start is the clone-and-compose route again until the `null-ai` command is on npm.

### Fixed
- The Docker install accepted assessments but never ran them.
- Assessments, automations and background checks went on in archived scopes, and "Delete scope" did nothing.
- Editing an automation replaced its schedule, or its interval or event, with a new weekly schedule.
- Changing a saved bearer token or session cookie kept the old value, and the note of a saved sign-in could not be cleared.
- A cancelled assessment could come back to life when a late answer from its worker arrived.
- The `null-ai` command could not be started from a fresh clone.

## [3.2.2] - 2026-12-02

### Added
- The `null-ai` command (`packages/cli`): one command starts Null AI from the ready-made images and opens it in your browser, signed in. `link`, `stop`, `logs` and `status` do the rest; settings live in `~/.null-ai/app/.env`. It is not on npm yet, so `npx null-ai` does not work yet.
- Ready-made backend and app images on GitHub's container registry, for amd64 and arm64, published by the release workflow when a version is tagged. The sandbox image is still built on your computer.
- GitHub Actions CI: typecheck, lint, build and tests on every push and pull request, and a build and smoke test of the sandbox image when it changes.
- `docker compose exec backend npm run link` prints your sign-in link again from the running container.
- A trailer at the top of the README: the real screens, from one command to the report.

### Changed
- The backend can reach `host.docker.internal` on Linux too, so a model server on your computer (Ollama, vLLM, LM Studio) works the same as on Docker Desktop.

### Removed
- The plan layer that 3.2.0 still carried: one built-in plan that allowed everything, its checks, and `GET /api/profile/subscription`. Nothing was ever limited by it; now the code no longer asks.

## [3.2.1] - 2026-12-02

Tagged, not published: its backend image name belonged to a private package, so the release stopped. 3.2.2 is the same release with the backend image named `null-ai-server`.

## [3.2.0] - 2026-11-26

### Added
- **Open-source release** of Null AI under the Apache License 2.0: NullSquare's platform for one person, on their own computer.
- One Docker Compose stack (`docker-compose.yml`): PostgreSQL 16, local S3-compatible storage (SeaweedFS), the app, and a sealed sandbox network whose only way out is `sandbox-gateway`, an iptables firewall to the public internet.
- `--profile lab` adds OWASP Juice Shop (`juice-shop.lab`) as a practice target.
- Pentest, whitebox code review pinned to a commit, compliance readiness reviews (SOC 2, ISO 27001, NIST CSF, PCI DSS, HIPAA, GDPR), and PDF reports rendered locally.
- A reproducible sandbox image with 55 tools (`services/sandbox`) and 108 skills (`services/backend/config/skills`).
- Your own model: Continue with ChatGPT, a Claude API key, an OpenAI, DeepSeek, Qwen or Moonshot key, or any OpenAI-compatible server through `models.seed.json`.
- The owner key: the app answers on 127.0.0.1 only, and only to the browser holding the link it prints.

### Removed
- The hosted product: accounts, billing, credits, admin, partners, email, push and marketing.

[Unreleased]: https://github.com/Null-Square/null-agent/compare/v3.2.2...HEAD
[3.2.2]: https://github.com/Null-Square/null-agent/compare/v3.2.0...v3.2.2
[3.2.1]: https://github.com/Null-Square/null-agent/compare/v3.2.0...v3.2.1
[3.2.0]: https://github.com/Null-Square/null-agent/releases/tag/v3.2.0
