<div align="center">

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/hero-dark.svg" />
  <source media="(prefers-color-scheme: light)" srcset="docs/images/hero-light.svg" />
  <img alt="Null AI — The open-source AI pentester" src="docs/images/hero-dark.svg" width="100%" />
</picture>

<br /><br />

**Plans the test, runs 55 real security tools in a sealed sandbox, proves every finding, and writes the report — locally, with your own model.**

<p>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-Apache--2.0-F5D13A?style=flat&labelColor=111111" alt="License: Apache-2.0" /></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/badge/version-3.2.2-F5D13A?style=flat&labelColor=111111" alt="Version 3.2.2" /></a>
  <a href=".github/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Null-Square/null-agent/ci.yml?style=flat&label=CI&labelColor=111111" alt="CI Status" /></a>
  <img src="https://img.shields.io/badge/docker-compose%2028.1%2B-111111?style=flat&logo=docker&logoColor=F5D13A" alt="Docker Compose 28.1+" />
  <img src="https://img.shields.io/badge/node-22%2B-111111?style=flat&logo=node.js&logoColor=F5D13A" alt="Node.js 22+" />
  <a href="CONTRIBUTING.md"><img src="https://img.shields.io/badge/PRs-welcome-F5D13A?style=flat&labelColor=111111" alt="PRs Welcome" /></a>
</p>

<p>
  <a href="#quick-start">Quick Start</a> &nbsp;·&nbsp;
  <a href="#bring-your-own-model">Models</a> &nbsp;·&nbsp;
  <a href="#architecture">Architecture</a> &nbsp;·&nbsp;
  <a href="#security-arsenal">55 Tools &amp; 108 Skills</a> &nbsp;·&nbsp;
  <a href="#security-model">Security</a> &nbsp;·&nbsp;
  <a href="#development">Develop</a>
</p>

<br />

<a href="docs/images/null-ai-trailer.mp4">
  <img src="docs/images/null-ai-trailer.webp" alt="Null AI trailer: docker compose up, connect a model, a verified Juice Shop scope, Start, the workbench running sqlmap in the sandbox, a confirmed SQL injection with its evidence, and the PDF report" width="100%" />
</a>

<sub>
  <a href="docs/images/null-ai-trailer.mp4">Watch in full resolution (MP4)</a> · Real screens from the app, zoomed for clarity. The run is illustrated, against OWASP Juice Shop.
</sub>

</div>

---

## What Null AI does

Null AI is a complete, local-first security testing platform built for a single operator. Instead of summarizing scanner output or guessing vulnerabilities, it executes end-to-end assessments inside an isolated container environment and refuses to promote a lead to a finding until an independent validation step proves it.

| Discipline | How it works |
| :--- | :--- |
| **Autonomous Pentesting** | Maps the attack surface, enumerates services and endpoints, and tests weaknesses the way a human pentester would. Every finding passes a separate validation gate with reproducible proof. |
| **Whitebox & Code Review** | Reads source code from a local folder or a public Git URL pinned to a specific commit. Attach code to a live target and Null AI automatically elevates the pentest to source-aware whitebox testing. |
| **Compliance Readiness** | Runs evidence-backed readiness reviews across **SOC 2**, **ISO 27001**, **NIST CSF**, **PCI DSS**, **HIPAA**, and **GDPR** using the evidence and controls you supply. |
| **Proof-First Reports** | Keeps raw commands, HTTP traces, and source citations linked to every finding. Renders executive and technical reports to PDF directly on your machine. |

**Under the hood:**
- **55 real security tools** pre-wired in the sandbox (`nmap`, `nuclei`, `sqlmap`, `ffuf`, `semgrep`, `trivy`, `mitmproxy`, `dalfox`, `jwt-tool`, headless Chromium, and more).
- **108 executable domain skills** encoding real methodology for IDOR, JWT attacks, OAuth/OIDC, GraphQL, request smuggling, SSRF, race conditions, cloud, Kubernetes, and modern web frameworks.
- **100% local state** — Postgres, local S3-compatible object storage (SeaweedFS), encrypted credentials, and PDF rendering stay on your machine.

---

## Quick start

**Requirements:** [Docker](https://docs.docker.com/get-docker/) (Engine **28.1+** or current Docker Desktop) and [Git](https://git-scm.com/).

```sh
git clone https://github.com/Null-Square/null-agent.git
cd null-agent
docker compose --profile lab up -d
docker compose exec backend npm run link
```

Open the printed `http://localhost:8080/#key=…` link once, and you are signed in as you. The first start builds every image on your computer, the sandbox with its 55 tools included, which takes a while. Later starts take seconds.

The `lab` profile also starts [OWASP Juice Shop](https://owasp.org/www-project-juice-shop/) inside the sandbox network as a safe practice target (`juice-shop.lab`). Leave out `--profile lab` once you test your own authorized targets.

| Command | What it does |
| :--- | :--- |
| `docker compose --profile lab up -d` | Start Null AI |
| `docker compose exec backend npm run link` | Print your sign-in link again (it signs a browser in as you, so keep it private) |
| `docker compose --profile lab down` | Stop it; your data stays |
| `docker compose logs -f` | Follow the logs |
| `docker compose ps` | Show what is running |
| `git pull`, then `docker compose --profile lab up -d --build` | Update to the newest version |

Settings and model keys live in `.env` next to `docker-compose.yml` (see [`.env.example`](.env.example)).

First-time setup asks for four things: **your model**, **your organization**, **your target**, and **your authorization to test it**.

---

## Your first test

<p align="center">
  <img src="docs/images/scope.png" alt="Null AI scope view for OWASP Juice Shop — verified target with source code connected for whitebox testing" width="100%" />
</p>

Try a full end-to-end assessment against the bundled OWASP Juice Shop lab:

1. **Add the practice target** — In setup, enter `juice-shop.lab` as the website. Practice targets need no proof.
2. **Enable whitebox mode (optional)** — Open the scope's **Code** section and attach `https://github.com/juice-shop/juice-shop.git`. Null AI can now correlate live behavior with source code and run standalone **Code Review** assessments.
3. **Run the pentest** — Go to **Home**, choose **Pentest**, and click **Start the assessment**. Follow live planning and tool execution under **Assessments**, then inspect validated findings and evidence under **Risks**.

> [!IMPORTANT]
> **Authorized testing only.** Null AI tests a public website or address only after you have shown that you control it, with a DNS TXT record or a small file on it. Test only systems you own or have explicit written authorization to assess.

---

## Bring your own model

<p align="center">
  <img src="docs/images/model.png" alt="Null AI model settings: Continue with ChatGPT, Claude API key, or another provider" width="100%" />
</p>

Connect a model during onboarding or anytime under **Settings → Model**:

| Provider | How to connect |
| :--- | :--- |
| **ChatGPT** | Choose **Continue with ChatGPT** to sign in with your ChatGPT plan. *(Workspace admins may need to allow third-party apps.)* |
| **Anthropic (Claude)** | Provide a [Claude API key](https://platform.claude.com/docs/en/get-api-key). |
| **OpenAI, DeepSeek, Qwen, Moonshot** | Select **Another provider** and paste an API key. Available models load from the provider's catalog. |
| **Ollama, vLLM, LM Studio, or Custom Gateway** | Add any OpenAI-compatible server with streaming and tool calling to [`services/backend/config/seeds/models.seed.json`](services/backend/config/seeds/README.md). |

You can also supply keys via `.env` (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `QWEN_API_KEY`, `MOONSHOT_API_KEY` — see [`.env.example`](.env.example)) to auto-connect on startup.

<details>
<summary><strong>Example: connect a local Ollama model</strong></summary>

Add an entry to [`services/backend/config/seeds/models.seed.json`](services/backend/config/seeds/README.md) (use `http://host.docker.internal:11434/v1` when running Null AI in Docker Compose):

```json
{
  "name": "Local Model on Ollama",
  "provider": "OPENAI",
  "modelName": "llama3.1",
  "apiBaseUrl": "http://host.docker.internal:11434/v1",
  "isDefault": true,
  "contextWindow": 128000
}
```

Your model must support OpenAI-compatible chat completions with **streaming** and **tool calls**. On Linux, start Ollama with `OLLAMA_HOST=0.0.0.0` so the backend container can reach it.

</details>

Your chosen model provider receives only the prompts and tool context the agent sends it. Nothing else leaves your machine.

---

## Architecture

Null AI separates **control**, **execution**, and **validation** so findings are evidence-backed and sandboxed tools can never reach your host or local network.

```mermaid
flowchart LR
    User["Operator Browser<br/>(127.0.0.1 + Owner Key)"] --> App["Null AI App & Backend<br/>(Express + Drizzle)"]

    subgraph ControlPlane["Control Plane (Local Compose Network)"]
        App --> Planner["Planner<br/>(108 Skills + RoE)"]
        Planner --> Executor["Executors"]
        Executor --> Validator["Independent<br/>Validation Gate"]
        Validator --> Reports["Verified Findings<br/>& PDF Reports"]
        App <--> DB[("PostgreSQL 16")]
        App <--> S3[("SeaweedFS S3<br/>Traces & Workspaces")]
    end

    subgraph SealedNet["Sealed Sandbox Network (inhibit_ipv4: true)"]
        Sandbox["Ephemeral Sandbox<br/>(55 Tools + Headless Chromium)"]
        Lab["Optional Lab<br/>(juice-shop.lab)"]
        Gateway["sandbox-gateway<br/>(iptables Egress Firewall)"]
    end

    Executor -- "docker exec" --> Sandbox
    Sandbox <--> Lab
    Sandbox --> Gateway
    Gateway -- "Public Internet Only<br/>(LAN / Loopback / Host Blocked)" --> Targets(("Authorized Targets"))
```

- **Planner & Skills** — Breaks your objective into structured assessment phases, selecting from 108 methodology skills while enforcing scope boundaries and Rules of Engagement.
- **Executors & Ephemeral Sandboxes** — Run real commands and browser automation inside isolated containers, recording discovered assets, services, and leads.
- **Independent Validation Gate** — A lead only becomes a finding when a separate validation step reproduces and proves it, attaching the evidence chain directly to the report.
- **Rules of Engagement** — Each scope defines off-limits paths, testing depth, and proof boundaries.
- **Local Persistence** — All findings, assets, and runs live in PostgreSQL; traces, artifacts, and workspaces are stored in local S3-compatible SeaweedFS.

---

## Security arsenal

Null AI ships a reproducible, smoke-tested sandbox image ([`services/sandbox`](services/sandbox/README.md)) and an audited skill catalog ([`services/backend/config/skills`](services/backend/config/skills/README.md)).

<details>
<summary><strong>55 pre-installed sandbox tools</strong> (click to expand)</summary>

| Category | Tools |
| :--- | :--- |
| **Recon & Surface Discovery** | `subfinder`, `amass`, `assetfinder`, `dnsx`, `puredns`, `httpx`, `naabu`, `nmap` (+ NSE scripts), `whois`, `dig`, `cvemap` |
| **Crawling, URLs & Fuzzing** | `katana`, `gospider`, `gau`, `urlfinder`, `ffuf`, `gobuster`, `dirsearch`, `kiterunner` (`kr`), `arjun`, `unfurl`, `qsreplace`, `anew`, `LinkFinder`, SecLists & PayloadsAllTheThings |
| **Vulnerability & API Testing** | `nuclei` (+ templates), `sqlmap`, `dalfox`, `schemathesis`, `nikto`, `jwt-tool`, `grpcurl`, `wafw00f`, `interactsh-client`, `mitmproxy` |
| **SAST, Dependencies & Secrets** | `semgrep`, `bandit`, `trivy`, `gitleaks`, `trufflehog`, `SecretFinder`, `retire`, `ast-grep` |
| **TLS, Browser & Diagnostics** | `testssl.sh`, `tlsx`, `openssl`, headless `chromium`, `python3`, `node`, `curl`, `socat`, `iproute2`, `ripgrep` (`rg`), `fd`, `jq`, `yq` |

</details>

<details>
<summary><strong>108 executable domain skills</strong> (click to expand)</summary>

- **Web & API Exploitation:** SQLi, NoSQLi, XSS & DOM XSS, SSRF, SSTI, XXE, RCE, Command Injection, IDOR, Broken Auth, Session Management, JWT Attacks, OAuth/OIDC, CSRF, CORS, Clickjacking, HTTP Request Smuggling, Host Header & Header Injection, HTTP Parameter/Method Confusion, Web Cache Security, Race Conditions, Business Logic, Mass Assignment, Prototype Pollution, Path Traversal, Insecure Deserialization, Insecure File Uploads, Open Redirect, CSV Formula Injection, Secondary Server Injections, GraphQL, gRPC, SOAP, WebSockets, Webhook Security, Resource Consumption, Unsafe API Consumption.
- **Frameworks, Platforms & AI:** Next.js, Express, NestJS, Django, FastAPI, Rails, Laravel, Spring Boot, WordPress, Drupal, Joomla, Auth0, Supabase, Firebase/Firestore, Grafana/Prometheus, AI Application Security, Client-Side Trust Boundaries, JS Surface Analysis, SPA Recon.
- **Cloud, Infrastructure & Supply Chain:** AWS, Azure, GCP, Kubernetes Security, IaC & Container Security, Software Supply Chain, Network Recon, Subdomain Takeover, Cryptographic Implementation, CVE Verification, Web Security Misconfiguration.
- **Code Review & Whitebox:** Source-Aware Whitebox, Code Review Mapping, Planning, Analysis, Validation, and Reporting.
- **Compliance & Governance:** Compliance Planning, Technical Readiness, Access Control, Evidence Review, Governance Review, and Reporting.
- **Tooling Methodologies:** Dedicated operational playbooks for `nmap`, `nuclei`, `httpx`, `subfinder`, `naabu`, `katana`, `ffuf`, `sqlmap`, `dalfox`, `semgrep`, `trivy`, `gitleaks`, `trufflehog`, `schemathesis`, `jwt-tool`, `grpcurl`, `interactsh`, TLS, Python, and browser automation.

</details>

---

## Security model

Null AI is designed so you can safely run active security tooling on your own workstation:

| Boundary | Enforcement |
| :--- | :--- |
| **Host Access** | The app and API bind exclusively to `127.0.0.1`. Every API request requires your browser's owner key (stored in `~/.null-ai/owner-key` or the backend-only Docker volume). |
| **Sealed Sandbox Network** | Sandboxes attach to a dedicated bridge with `inhibit_ipv4: true`. Their only route out is `sandbox-gateway`, an `iptables` firewall that allows public internet traffic while rejecting RFC1918 private ranges, loopback, link-local, and `host.docker.internal` — so sandboxes cannot reach your database, the Null AI backend, your host services, or your LAN. |
| **Target Authorization** | A public target is tested only after you have shown that you control it. A DNS TXT record covers a domain and its subdomains; a file covers the one host it is on. Null AI looks for the proof again every day, and stops testing the target when it has been gone for 14 days. Private networks, which only your own runner can reach, and the practice targets in `NULL_AI_LAB_TARGETS` need no proof. |
| **Secrets at Rest** | Model API keys and scope credentials are encrypted in PostgreSQL using 256-bit keys auto-generated into a backend-only secrets volume on first boot. |

Read [SECURITY.md](SECURITY.md) for the full threat model and how to report security vulnerabilities privately.

---

## Development

**Requirements:** Node.js **22.18+** and Docker.

```sh
npm ci
npm run dev
```

`npm run dev` starts PostgreSQL, SeaweedFS, and the sealed `sandbox-gateway` in Docker (building the sandbox image on first run), runs database migrations and seeds, and launches the backend and frontend from source. Open the link the backend prints on startup.

Before opening a pull request, verify types, linting, and tests:

```sh
npm run typecheck
npm run lint
npm test
```

### Repository layout

| Path | Description |
| :--- | :--- |
| [`services/backend`](services/backend) | Express API, agent orchestration kernel, skill catalog, sandbox controller, and Drizzle/PostgreSQL persistence |
| [`services/frontend`](services/frontend) | Web workspace (React, Vite, Tailwind) |
| [`services/sandbox`](services/sandbox/README.md) | Reproducible Dockerfile, 55-tool manifest, version lockfile, and smoke test suite |
| [`services/shell-server`](services/shell-server) | WebSocket private-runner bridge embedded in the sandbox image |
| [`packages/cli`](packages/cli) | The `null-ai` command: starts the release with Docker and opens it, signed in |
| [`packages/contracts`](packages/contracts) | Shared domain contracts and TypeScript types |
| [`packages/design-tokens`](packages/design-tokens) | NullSquare brand tokens, assets, and shared UI primitives |

See [CONTRIBUTING.md](CONTRIBUTING.md) and our [Code of Conduct](CODE_OF_CONDUCT.md) to get involved.

---

## Acknowledgements & license

Null AI is the platform built by [NullSquare](https://nullsquare.net), open-sourced for anyone to run locally on their own machine.

Portions of the GraphQL/Next.js skills and prompt structure were adapted from [Strix](https://github.com/usestrix/strix) (Apache-2.0), and select UI primitives were adapted from [shadcn/ui](https://github.com/shadcn-ui/ui) (MIT). See [NOTICE](NOTICE) for complete attribution and the licenses of third-party tools downloaded during sandbox image builds.

Licensed under the [Apache License 2.0](LICENSE).
