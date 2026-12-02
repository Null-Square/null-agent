# Changelog

All notable changes to Null AI are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Changed
- The README's quick start is the clone-and-compose route again until the `null-ai` command is on npm.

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
