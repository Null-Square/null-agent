# Changelog

All notable changes to Null AI are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

One lane, done properly: you test what you own, from your own computer. The Docker install of 3.2.2 accepted assessments but never ran them, so please update.

### License
- **Null AI is now under the Functional Source License (FSL-1.1-ALv2).** You may use, change and share it, inside a company too. You may not sell it, or offer it or something that does the same to others as a commercial product or service. Each version becomes Apache-2.0 two years after its release. The releases up to v3.2.2 were published under Apache-2.0 and stay under it; everything after them is under the new license, also before the next release.

### Added
- **You can approve the plan first.** The start page asks whether an assessment starts by itself once its plan is written, as before, or waits until you have approved it, asked for changes or discarded it. In the API it is the field `approvePlan`.
- **Your office or home network can be tested straight from this computer.** Name the addresses or ranges in `NULL_AI_PRIVATE_NETWORKS` in `.env`. The sandbox reaches exactly those; every other private address stays closed.
- Your own callback server (`INTERACTSH_SERVER_URL`, `INTERACTSH_SERVER_AUTH_TOKEN`) and a key for the NVD (`THREAT_WATCH_NVD_API_KEY`) can be set in `.env`. The Docker install did not pass them on.
- Archive a scope, and restore it later. Archiving stops its running assessments, switches its automations off and keeps everything it found.
- Automations can also start when something happens: a new asset or risk, a risk that changes its status, or an assessment that finishes.
- Schedules run on the clock of the time zone you choose.
- Setup can be put off ("Set up later"). It goes on where it stopped, also after a reload or in another tab.
- One public address can be a target: a small file on its web server shows that you control it.
- Verified targets are checked again every day. When the proof is gone the app says so at once, and testing of that target stops after 14 days.
- When an assessment starts, the app names the targets it leaves out because nobody has verified them.
- The report of an assessment has a tab of its own, to read there and to download as PDF or Markdown.
- The page of an assessment lists every agent that worked on it, over all phases, and what each of them did, step by step.
- The assistant has a page of its own with every conversation about a scope: read one again, go on with it, rename or delete it. Before, only the last five were within reach.
- You can write to an agent that has stopped, in its workbench. It goes on with what you wrote in mind, and so do the helpers it had given work to.
- The audit log also records every use of your sign-in link, approvals, exported reports, connected and removed models, started and stopped sessions, and what automations start.

### Changed
- **A proof covers only what it proves.** A DNS record covers the domain and all its subdomains. A file covers the one host it is on, and its `www.` form. A scope you verified with a file is tested on that host only from now on; add the DNS record if its subdomains belong to you too.
- A private network range in a scope no longer lets unverified public targets of that scope be tested.
- A range of public addresses can no longer be added, because nobody can show that they control all of it. Add its addresses one by one, or the domains on them.
- Practice targets (`NULL_AI_LAB_TARGETS`) must have private names such as `juice-shop.lab`. They are verified as soon as they are added.
- Assessments, recordings and conversations are kept until you delete them. The old limits (14 days for recordings, 30 for conversations, and each conversation took its assessment with it) are off unless you set them.
- An automation that could not start says why, on its page and once in the inbox, and when it tries again.
- An automation waits for the assessment it started before. It answers only to events in its own scope, and never to an assessment that an event started.
- Known services of an asset are read again only while its scope is in use and its target is verified.
- The app works on every window size, waits for its server instead of claiming that access is restricted, and asks before it stops or deletes something.
- An error says what did not happen and why, in the app and in the API. Before, many said "Something went wrong", or nothing at all.
- API: a malformed id answers 404 and a value that cannot be used 400, instead of 500. A chat without a connected model answers 409 `llm.not_connected`.
- API: `DELETE /api/app/scopes/{id}` archives and answers 200 with what it stopped. `POST /api/app/scopes/{id}/restore` undoes it, and `GET /api/app/scopes?include=archived` lists archived scopes too. `PUT` no longer takes a `status`.
- **PDF reports speak for your organization.** They carry its name instead of the name of Null AI's makers, and no longer show a "digital signature" that signed nothing. Tables, diagrams and long lines stay readable in print.
- The pages of an assessment are rebuilt. They say how it stands and what is missing, list the worst risks first, keep what a code review could not prove apart from its risks, and work on a phone. The address remembers the open tab.
- The list of assessments shows when each one started, and always offers to start the next one.
- The workbench is rebuilt. It says in plain words how the agent stands, follows it from phase to phase, shows what it runs and which steps it set itself, and also works in a narrow window and on a phone.
- An agent that cannot go on by itself says why, for example that the model provider does not know the model, and what you can do. The list of assessments and the dashboard show that it waits for you. Before, it looked as if somebody had paused it.
- What the assistant wants to change is shown in words, field by field, before you approve or deny it.
- A message of yours that did not arrive is marked "Not sent".
- API: `GET /api/app/runs/{id}/helpers` lists the agents that got a part of the work, over all phases. The PDF of a report is also made for code reviews.
- API: a paused assessment that only a person can help has the `pauseReason` `awaiting_user`; it was `manual` before. A session names its scope and its assessment. `GET /api/app/chat/sessions` no longer sends along everything the server holds of a session.
- API: a web page of another address is refused, the port included, and there are no CORS answers any more. Scripts and command-line tools are not affected. `GET /health/extended` needs the owner key. The web app always calls its own address, so its build option `VITE_API_BASE_URL` is gone.
- Risks are listed worst first, everywhere: open before closed, then by severity. A long list used to keep the newest ones instead of the worst. Filters stay in the address, and long lists show 100 rows and then more on request.
- An assessment that waits says for what, and can be continued.
- The README's quick start is the clone-and-compose route again until the `null-ai` command is on npm.
- A new trailer and new pictures. They are drawn by code in `docs/film`, so they can change with the app.

### Fixed
- The Docker install accepted assessments but never ran them.
- **An assessment that had finished its tests was told to write only a preliminary report**, because the check before writing counted the report itself as open work. It was also told that no step of the plan was done and no scanner had run, because it looked only at its own part of the work.
- A correct report was refused when it named risks of different severity close together, and every report phase left a red "zero findings filed" in the workbench, however many risks it reported.
- A model that named a tool which does not exist broke off its turn. It now gets an answer and goes on.
- Good plans were refused because of their wording: a step that validates something did not count as a test.
- In an install without a callback server, the suggestions for an agent put out-of-band testing first, whatever the question was.
- A planning agent that stopped too early was told to use a tool it does not have, and an agent that sent a wrong value learned only "Invalid input" where several forms are allowed.
- **Stop, Pause and Cancel did not end what the agent had started.** Its command went on in the sandbox, for a cancelled assessment up to two hours. Now all of it ends at once, and also when a command runs into its time limit.
- A changed model key, address or setting counted only after a restart of the server.
- With an empty account at the model provider, or a request the provider refuses, an assessment tried again and again. It now stops and says why.
- The server did not start when the sandbox image was missing, and it stopped when the database restarted.
- After a restart, the server could put an older copy of the work files over newer ones. It also fetched and stored the files of every cancelled assessment again at each start.
- An assessment that does not exist any more showed a page that kept loading. It now says so.
- Assessments, automations and background checks went on in archived scopes, and "Delete scope" did nothing.
- Editing an automation replaced its schedule, or its interval or event, with a new weekly schedule.
- Changing a saved bearer token or session cookie kept the old value, and the note of a saved sign-in could not be cleared.
- The history of a risk said "State changed", but not from what to what, and showed internal ids. It now tells in words what happened and why. A risk that a later code review no longer finds is closed with an entry; before, it was closed without a trace, and the dashboard did not count it as resolved that day.
- The dashboard called the risks found on a day "Potential", whatever their state.
- Building the sandbox image failed when GitHub limited the requests of your address, because the templates of `nuclei` were then missing.
- After a restart of the server, the workbench showed the steps of finished plans as "Not started".
- An assessment that failed was shown as "Idle", and phases that never began as failed.
- The Agents tab forgot the agents of a phase as soon as the next phase began, and showed only the first 100 messages of an agent.
- PDF reports showed empty boxes in place of emoji and of Chinese, Japanese and Korean text in the Docker install.
- In the Docker install, reloading the Assets page or opening a link to an asset showed an error page of the web server.
- A tab that was open during an update could not open further pages. It now loads the new version by itself.
- In lists with buttons in their rows, the column titles did not stand over their columns.
- The workbench showed the memory of the model as nearly empty, because input from the provider's cache was not counted.
- Looking at a conversation with the assistant moved it to the top of the list, as if somebody had just written in it.
- A cancelled assessment could come back to life when a late answer from its worker arrived.
- The `null-ai` command could not be started from a fresh clone.
- Setup lost its verification instructions after a reload, made a new code when you changed the method, and wiped the description of the organization when it ran again.
- Companies with a one- or two-letter name could not finish setup.

### Removed
- **Private runners**, and with them the queue and the choice of where an assessment runs. Null AI already runs on your computer; for a private network, name it in `NULL_AI_PRIVATE_NETWORKS`. The update keeps all assessments and results. It cancels assessments that still waited for a runner, deletes automations that started when a runner went offline, and deletes the list of runners.
- What was left of a hosted service: a monitoring stack, the sending of traces to a collector (`OTEL_TRACES_ENABLED`, written down nowhere), notification kinds and rights nobody could use, and packages and files that nothing needs.
- `POST /api/app/scopes/{id}/verify-auto`, a developer shortcut that verified a target without any proof.

### Security
- **A program in the sandbox could read and change files of your computer.** It shares its working folder with the app. When it left a link there (`report.md` pointing to a private key, for example), the app followed that link: it handed the file to the agent, published it with the report, or wrote to it. The list of files to publish could name files outside the folder too, and sub-agents, saved browser sessions, checkpoints and downloads had the same hole. The app no longer follows a link out of a working folder, and the folders of sub-agents are mounted in a way that Docker itself keeps inside.
- **What a report quotes from a target could run as a script** while its PDF was made, in a browser that ran as root in the backend's container. Quoted markup is now shown as text. That browser runs as `nobody`, does not get the backend's settings and keys, and reaches no network.
- In the app, a diagram in a text of an agent could run scripts too, and such a text could load pictures from any server, which told that server when you read it. Diagrams are now drawn without scripts, and only screenshots of the assessment itself are shown.
- **A page of another program on this computer could use the app as you.** A browser sends your sign-in to every port of `localhost`, so a vulnerable practice shop open on `localhost:3000` could have read your results and started assessments. The app now answers its own pages only. A link to it still opens it.
- The browser gets a second set of rules (a content security policy): only the app's own scripts run, nothing is loaded from or sent to another server, and no other page can frame the app.
- A link to the assistant could start a conversation, and with it costs for the model, as soon as you opened it. It now only fills in the question.
- **Anyone who could reach the server could stop it, without a key**, by breaking off a connection to the address where private runners signed in. That address is gone.
- **Scanners are held to the scope.** The browser and the HTTP tools refused addresses outside of it, but `nmap` or `sqlmap` in the shell did not. What a script of the agent does by itself is still not checked; [SECURITY.md](SECURITY.md) names this and the other limits.
- A website could send the server to addresses on your computer or in the containers beside it, by redirecting it while setup looked at its first page.
- Every agent is told that what it reads on a target is data and never an order.
- Packages with known vulnerabilities were updated. Three warnings remain in what ships: two of the lowest level in the diagram library, and one in zod about very large inputs, whose correction needs its next main version. The server reads no JSON above 10 MB.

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
