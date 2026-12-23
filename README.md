<div align="center">

<img src="docs/images/banner.svg" alt="Null AI. The AI pentester that runs on your own computer." width="100%" />

<br />

**It plans the test, attacks your own systems with 55 real security tools in a sealed sandbox,<br />
proves what it finds, and writes the report. Your computer. Your model. Your rules.**

<p>
  <a href="#free-to-use-not-to-resell"><img src="https://img.shields.io/badge/license-FSL--1.1--ALv2-F5D13A?style=flat-square&labelColor=000000" alt="License: FSL-1.1-ALv2" /></a>
  <a href="CHANGELOG.md"><img src="https://img.shields.io/github/package-json/v/Null-Square/null-agent?style=flat-square&label=version&labelColor=000000&color=F5D13A" alt="Version" /></a>
  <a href="https://github.com/Null-Square/null-agent/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/Null-Square/null-agent/ci.yml?style=flat-square&label=CI&labelColor=000000" alt="CI status" /></a>
  <img src="https://img.shields.io/badge/Docker-28.1%2B-F5D13A?style=flat-square&labelColor=000000&logo=docker&logoColor=FFFFFF" alt="Docker Engine 28.1 or later" />
</p>

<p>
  <a href="#quick-start">Quick start</a> &nbsp;·&nbsp;
  <a href="#your-first-test">First test</a> &nbsp;·&nbsp;
  <a href="#bring-your-own-model">Models</a> &nbsp;·&nbsp;
  <a href="#sealed-by-design">Architecture</a> &nbsp;·&nbsp;
  <a href="#55-tools-108-skills">Tools and skills</a> &nbsp;·&nbsp;
  <a href="#free-to-use-not-to-resell">License</a>
</p>

<br />

<a href="docs/images/null-ai-trailer.mp4">
  <img src="docs/images/null-ai-trailer.webp" alt="The trailer. Somebody types ' OR 1=1-- into a sign-in form and is welcomed as admin. Find it first: docker compose up starts Null AI with 55 tools in a sealed sandbox. It finds the hole, proves it, and writes the report." width="100%" />
</a>

<sub><a href="docs/images/null-ai-trailer.mp4">Watch it in full resolution</a> (34 seconds). These are real screens, filled with an example test of the practice shop <a href="https://owasp.org/www-project-juice-shop/">OWASP Juice Shop</a>.</sub>

</div>

<br />

## How a test goes

<img src="docs/images/plans.webp" alt="Plans it. The app shows a plan that waits for an answer: approve it, ask for changes, or discard it." width="100%" />

Say what worries you, or take what Null AI suggests. It reads what may be tested and writes a plan. The plan starts by itself, or waits until you have approved it. You choose.

<br />

<img src="docs/images/finds.webp" alt="Finds it. The agent sends a sign-in request with ' OR 1=1-- as the address and gets a valid administrator session." width="100%" />

Then it works the way a pentester does. It maps what is there, follows what looks odd, and runs real tools against it. You see every command, and one sentence from you is enough to change its course.

<br />

<img src="docs/images/proves.webp" alt="Proves it. A critical, confirmed risk: SQL injection in the sign-in form gives administrator access, with evidence and the steps to repeat it." width="100%" />

A suspicion is not a finding. Each one goes through a separate step that repeats it from a clean start, wherever that is safe, and keeps the proof. Only then is it called confirmed.

<br />

<img src="docs/images/writes.webp" alt="Writes it down. Two pages of the PDF report: the summary, and the first finding with its request and a screenshot." width="100%" />

The report says what matters in its first lines and carries the proof: the request, the answer, how to repeat it, how to fix it. Read it in the app, or take it with you as PDF or Markdown.

<br />

## You watch, and you steer

<img src="docs/images/workbench.webp" alt="The workbench, half in the dark theme and half in the light one. On the left the navigation and the conversation with the agent, on the right the console with a running sqlmap command, and the plan with its steps." width="100%" />

In the workbench you talk with the agent while it works. Beside the conversation you see each command with its output, and how far the plan has come. Stop it whenever you like. A message from you, and it goes on.

<br />

## Three ways to look at what you own

| Kind | What it does |
| :--- | :--- |
| **Pentest** | Tests your websites, APIs and networks from the outside. Connect the source code too, and it reads the code first and then attacks the running system with what it learned. |
| **Code&nbsp;review** | Reads one exact commit from a folder or a public git address, and shows each weakness with its file and line. |
| **Compliance** | Goes through the controls of SOC 2, ISO 27001, NIST CSF, PCI DSS, HIPAA or GDPR, and records what holds, what does not, and why. |

**Automations** start any of them on a schedule, or when something happens: a new asset, a new risk, a finished assessment. In between, Null AI compares newly published vulnerabilities (NVD, CISA KEV, EPSS) with the software it has seen on your systems.

<br />

## Quick start

You need [Git](https://git-scm.com/) and [Docker](https://docs.docker.com/get-docker/): Docker Desktop 4.42 or later, or Docker Engine 28.1 or later with Compose 2.36 or later.

```sh
git clone https://github.com/Null-Square/null-agent.git
cd null-agent
docker compose --profile lab up -d
docker compose exec backend npm run link
```

Open the link that the last command prints. It signs your browser in as the owner, so keep it to yourself. Setup then asks for four things: your model, your organization, your website, and your word that you may test it.

The first start builds everything on your computer, the sandbox with its 55 tools included. That takes a while. Later starts take seconds.

| Command | What it does |
| :--- | :--- |
| `docker compose --profile lab up -d` | Starts Null AI, together with a practice shop to test on |
| `docker compose exec backend npm run link` | Prints your sign-in link again |
| `docker compose --profile lab down` | Stops it. Your data stays |
| `docker compose logs -f` | Follows the logs |
| `git pull`, then the first command with `--build` | Updates to the newest version |

Settings and model keys go into a file named `.env` next to `docker-compose.yml`. [`.env.example`](.env.example) explains each of them.

<br />

## Your first test

The practice shop is [OWASP Juice Shop](https://owasp.org/www-project-juice-shop/), a web shop that is broken on purpose. It runs inside the sandbox network, and testing it needs no proof.

1. In setup, enter `juice-shop.lab` as your website.
2. If you like, open the **Code** section of the scope and connect `https://github.com/juice-shop/juice-shop.git`, so that the agent can read the source as well.
3. On **Home**, press **Start the assessment**. Follow it in the workbench, and find what it proved under **Risks**.

When you move on to your own systems, leave out `--profile lab`.

> [!IMPORTANT]
> **Test only what is yours.** Null AI tests a public address only after you have shown that you control it, with a DNS record or a small file on the server. Everything you test has to belong to you, or you need written permission for it.

**Your internal network** is closed to the sandbox until you name the part you may test, in `.env`:

```dotenv
NULL_AI_PRIVATE_NETWORKS=10.20.0.0/24,192.168.50.7
```

<br />

## Bring your own model

Connect one during setup, or later under **Settings → Model**.

| Provider | How to connect |
| :--- | :--- |
| **ChatGPT** | **Continue with ChatGPT** signs in with your ChatGPT plan. In a workspace, an admin may have to allow third-party apps. |
| **Anthropic (Claude)** | A [Claude API key](https://platform.claude.com/docs/en/get-api-key) |
| **OpenAI, DeepSeek, Qwen, Moonshot** | An API key, under **Another provider** |
| **Ollama, vLLM, LM Studio, your own gateway** | Any server that speaks the OpenAI format with streaming and tool calls, added to [`models.seed.json`](services/backend/config/seeds/README.md) |

Keys can also come from `.env` (`ANTHROPIC_API_KEY`, `OPENAI_API_KEY`, `DEEPSEEK_API_KEY`, `QWEN_API_KEY`, `MOONSHOT_API_KEY`).

<details>
<summary><strong>Example: a model on this computer, with Ollama</strong></summary>

<br />

Add an entry to [`services/backend/config/seeds/models.seed.json`](services/backend/config/seeds/README.md):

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

On Linux, start Ollama with `OLLAMA_HOST=0.0.0.0`, so that the backend container can reach it.

</details>

**No account, no telemetry.** Your model provider receives what the agent sends it, and your targets receive the tests. Besides that, Null AI loads public vulnerability lists, and some tools ask public sources such as certificate logs. Nothing goes to us.

<br />

## Sealed by design

<img src="docs/images/architecture.svg" alt="How Null AI is built. On your computer: your browser, Null AI, your data, and a sealed sandbox network with 55 tools, a practice shop and a gateway as the only way out. Outside: your model, your targets, and your own network, which stays closed." width="100%" />

| The promise | How it is kept |
| :--- | :--- |
| **Only&nbsp;you&nbsp;get&nbsp;in** | The app answers on `127.0.0.1` only, and only to a browser that holds your owner key. Pages of other websites are refused. |
| **The&nbsp;tools&nbsp;stay&nbsp;in** | They run in a container on a network of its own. The only way out is a firewall that opens the public internet and closes everything private: this computer, your database, your local network. The ranges you name yourself are the exception. |
| **Targets&nbsp;need&nbsp;proof** | A DNS record covers a domain and its subdomains, a file covers the one host it is on. The proof is looked for again every day. When it has been gone for 14 days, testing stops. |
| **Tests&nbsp;stay&nbsp;in&nbsp;scope** | The browser, the HTTP tools and the scanners refuse addresses outside of the scope, and everything you have excluded. |
| **Stop&nbsp;means&nbsp;stop** | Stopping an assessment ends its commands in the sandbox at once. |
| **Secrets&nbsp;are&nbsp;encrypted** | Model keys and sign-ins for your targets are stored under keys that are made on your computer at the first start. |
| **It&nbsp;is&nbsp;on&nbsp;record** | The audit log shows what was approved, started, changed, exported or deleted, and when. |

[SECURITY.md](SECURITY.md) names the limits as well, and how to report a vulnerability privately.

<br />

## 55 tools, 108 skills

<img src="docs/images/tools.webp" alt="A board of 55 tiles, one for each tool in the sandbox, from subfinder and nmap to sqlmap and Chromium." width="100%" />

The tools do the work, and the skills know how: 108 written methods, from access control and business logic to request smuggling, Kubernetes and OAuth. The agent picks what fits your target and reads it before it starts.

<details>
<summary><strong>All 55 tools</strong></summary>

<br />

| For | Tools |
| :--- | :--- |
| **Finding what is there** | `subfinder`, `amass`, `assetfinder`, `dnsx`, `puredns`, `httpx`, `naabu`, `nmap`, `whois`, `dig`, `cvemap` |
| **Crawling and fuzzing** | `katana`, `gospider`, `gau`, `urlfinder`, `ffuf`, `gobuster`, `dirsearch`, `kiterunner`, `arjun`, `unfurl`, `qsreplace`, `anew`, `LinkFinder` |
| **Testing websites and APIs** | `nuclei`, `sqlmap`, `dalfox`, `schemathesis`, `nikto`, `jwt-tool`, `grpcurl`, `wafw00f`, `interactsh-client`, `mitmproxy` |
| **Code, dependencies, secrets** | `semgrep`, `bandit`, `trivy`, `gitleaks`, `trufflehog`, `SecretFinder`, `retire`, `ast-grep` |
| **TLS, browser, everyday work** | `testssl.sh`, `tlsx`, `openssl`, `chromium`, `python3`, `node`, `curl`, `socat`, `ip`, `rg`, `fd`, `jq`, `yq` |

SecLists, PayloadsAllTheThings and the nuclei templates are included. [How the image is built](services/sandbox/README.md)

</details>

<details>
<summary><strong>What the 108 skills cover</strong></summary>

<br />

- **Web and API:** SQL and NoSQL injection, XSS, SSRF, SSTI, XXE, command injection, access control, broken authentication, sessions, JWT, OAuth and OIDC, CSRF, CORS, clickjacking, request smuggling, host headers, web caches, race conditions, business logic, mass assignment, prototype pollution, path traversal, deserialization, file uploads, open redirects, GraphQL, gRPC, SOAP, WebSockets, webhooks.
- **Frameworks and platforms:** Next.js, Express, NestJS, Django, FastAPI, Rails, Laravel, Spring Boot, WordPress, Drupal, Joomla, Auth0, Supabase, Firebase, Grafana, Prometheus, and applications built on AI models.
- **Cloud and supply chain:** AWS, Azure, GCP, Kubernetes, containers and infrastructure as code, software supply chain, subdomain takeover, cryptography, checking known vulnerabilities.
- **Code review and compliance:** mapping a code base, following data through it, validating what looks wrong, evidence and governance reviews.
- **The tools themselves:** how to use nmap, nuclei, sqlmap, ffuf, semgrep, trivy and others well, and gently.

[Read them all](services/backend/config/skills/README.md)

</details>

<br />

## Good to know

- **A clean report is no guarantee.** An AI agent can miss things, as people can. Null AI makes sure that what it calls confirmed has been shown to work, not that nothing is left.
- **It is a tool for one person at one computer.** It has no user accounts and does not belong on a public server. In a team, everyone runs their own.
- **A compliance check is preparation.** It finds gaps before the auditor does. It is not a certificate.
- **Your model does the thinking.** A stronger one finds more, and every assessment uses its tokens. You can stop at any time and go on later.

<br />

## Free to use, not to resell

Null AI is under the [Functional Source License](LICENSE) (FSL-1.1-ALv2). Everybody can read the source. In practice it means:

| You may | You may not |
| :--- | :--- |
| Use it in your company, on your own systems, as much as you like | Sell it, or a product built from it that does the same |
| Read, change and share it under the same license | Host it for others as a commercial service |
| Use it for teaching and research | Take our names and notices off it and call it yours |

Two years after its release, each version turns into plain Apache-2.0. The releases up to v3.2.2 already are. This is a summary; the [license](LICENSE) is what counts. You would like to do something it does not allow? Write to [null@nullsquare.net](mailto:null@nullsquare.net).

<br />

## Development

You need Node.js 22.18 or later, and Docker.

```sh
npm ci
npm run dev
```

This starts the database, the storage and the sealed gateway in Docker, and runs the server and the web app from source. Open the link it prints. Before you open a pull request, run `npm run typecheck`, `npm run lint` and `npm test`.

| Path | What is in it |
| :--- | :--- |
| [`services/backend`](services/backend) | The API, the agent, its skills, the control of the sandbox, the database |
| [`services/frontend`](services/frontend) | The web app |
| [`services/sandbox`](services/sandbox/README.md) | The image with the 55 tools |
| [`packages/cli`](packages/cli) | The `null-ai` command, which starts a release with Docker |
| [`packages/contracts`](packages/contracts) | Types and rules that the server and the web app share |
| [`packages/design-tokens`](packages/design-tokens) | Colors, icons and components |
| [`docs/film`](docs/film) | The trailer and the pictures on this page. They are drawn by code |

[CONTRIBUTING.md](CONTRIBUTING.md) tells you the rest. There is a [code of conduct](CODE_OF_CONDUCT.md).

<br />

## Thanks

To [Strix](https://github.com/usestrix/strix) (Apache-2.0), from which parts of two skills and of one prompt are adapted, to [shadcn/ui](https://github.com/shadcn-ui/ui) (MIT) for some components, and to everybody who writes and maintains the tools in the sandbox. [NOTICE](NOTICE) names them and their licenses.

<sub>Null AI is made by <a href="https://nullsquare.net">NullSquare</a>.</sub>
