# Security

Null AI runs on your computer, for one person. This page says what protects you, and where that protection ends.

## Report a vulnerability

Write privately to [null@nullsquare.net](mailto:null@nullsquare.net), and ask for a private channel before you send sensitive material. Tell us the commit, your operating system, the Docker version, and the shortest way to repeat it, without real data. Please do not open a public issue for it.

## What protects you

- **Who can use it.** The app and its API answer only on this computer (127.0.0.1), and only a browser that holds the owner key counts as you. The key is in the link that `npm run link` prints. It is kept in the backend's own volume under Docker, or in `~/.null-ai/owner-key` during development. Any program that runs as your own user can read it there, so keep your account to yourself.
- **Where the tools run.** In a container on a sealed network. The only way out is a firewall that opens the public internet and closes every private network: this computer, the database, the app, the devices around you. The exceptions are the practice shop and the ranges you name in `NULL_AI_PRIVATE_NETWORKS` (and this computer, if its own address lies in one of them). The agent's browser runs in there too. `docker compose` and `npm run dev` both use this network. With `SANDBOX_NETWORK` unset, sandboxes would join Docker's default network without the seal, and the backend says so.
- **What it may test.** Only targets you verified. A DNS TXT record covers a domain and its subdomains; a file covers the one host it is on. The proof is looked for again every day, and testing stops when it has been gone for 14 days. The private ranges you name yourself and the practice targets in `NULL_AI_LAB_TARGETS` need no proof. The agent's browser, its HTTP tools and the known scanners refuse an address outside of the scope, and everything you have excluded.
- **What is stored.** Model keys and sign-ins for your targets are encrypted in the database. The keys for that are made at the first start and lie in the backend's own volume. Results, reports and recordings are not encrypted; they are as safe as your disk.

## Where it ends

- **An agent makes mistakes.** The check of the scope reads what a tool is told to do. It does not see what a script of the agent does by itself, a list of hosts in a file, or where a page redirects the browser. The firewall keeps all of that away from private networks, but not from other public addresses. There, only the agent's instructions hold it back.
- **Rules in words are instructions, not barriers.** That goes for paths to leave alone, for testing hours, and for the depth you choose for a test. If the agent must not touch a system, exclude its domain or its address.
- **A target can talk to the agent.** Text on a page may try to give it orders. It is told to treat everything it reads as data, but no model is immune. The sign-ins you save for a target lie readable in the sandbox during a test, because the agent has to type them. Use test accounts that can do no more than the test needs.
- **A test leaves traces.** It can create accounts and entries, fill logs, and slow a system down. Have a backup, and test a copy where you can.
- **It is not a server.** Do not put it on a public address, and do not share your link.

## What leaves your computer

- **Your model provider** receives what the agent sends it: its instructions, and what it reads and finds on your targets. With a model on your own computer, that stays here.
- **Your targets** receive the tests.
- **Public sources.** Some tools look up your domains in certificate logs, web archives and the DNS. The server loads lists of known vulnerabilities (NVD, CISA, EPSS). A sandbox asks `ifconfig.io` for its public address.
- **A callback server**, for weaknesses that only show when a target calls back. The agent can use a public one (interactsh). Name your own in `INTERACTSH_SERVER_URL` and `INTERACTSH_SERVER_AUTH_TOKEN`.

Nothing goes to NullSquare. There is no telemetry.
