<p align="center">
  <img src="assets/ESP.WEB.Logo.png" alt="EdgeSimPy System C4 Architecture" width="70%" />
</p>

<h1 align="center">EdgeSimPy.WEB.docs</h1>
<p align="center">
  <b>Documentation for the EdgeSimPy Web Platform</b>
</p>

---

## Overview

The `EdgeSimPy.WEB` system is a modular, microservices-based platform for simulating and analyzing Edge Computing environments. The system is composed of several independent services, each responsible for a specific aspect of the platform. Below is a high-level overview of the architecture and its main components.

How the parts fit together: [docs/architecture.md](docs/architecture.md).

---

## Run everything

You need Docker with Compose and `make`.

People can confirm their emails and reset their passwords, which starts turned off: an admin turns it on in **Admin > Features**. They also get an email when something is shared with them, and the addresses in `ADMIN_EMAILS` when someone asks to show an algorithm to everyone. No email is really sent: open the mailbox in http://localhost:8025 to see them. The browser tests read it too.

```sh
git clone https://github.com/ArielMAJ/EdgeSimPy.WEB.Sys.git
cd EdgeSimPy.WEB.Sys
make up
```

`make up` gets the repositories of the services, which don't come with `git clone`, and starts everything. Without it, `docker compose up` has nothing to build. After the first time, `docker compose up --build --wait` does the same, until a new version changes the services.

Then open <http://localhost:5173> and create an account. No other configuration is needed. `.env.example` lists what can be changed, such as ports and how many simulations run at once.

| Command | What it does |
| --- | --- |
| `make check` | Goes from sign up to results in the running system, and checks that accounts can't see each other |
| `make e2e` | Uses the app in a browser with Playwright, in a new system started with `ADMIN_USER_IDS=1,2,3,4 ADMIN_EMAILS=e2e-admin-emails@example.com LIMITS_MULTIPLIER=5 MAX_ACCOUNTS=300 make up` |
| `make logs` | Follows the logs |
| `make down` | Stops it and keeps the data |
| `make reset` | Stops it and deletes the data |

To open the app on another device in the same network, set `PUBLIC_BFF_URL` and `ALLOWED_ORIGINS` in `.env` as `.env.example` shows, and run `make up` again.

The version of each service is the one of its submodule. ARTA.Credits and ARTA.Flags are the exceptions, with their versions in `credits.version` and `flags.version`: they name commits with SHA-256, and Git can't have them as submodules here.

The keys in `docker-compose.yaml` are public and only good for your own computer.

---

## Tests

Each repository runs its own tests in every pull request. The pull request also starts the whole system with Docker, with that change and the versions of `dev` here, and uses it with Playwright on the sizes of a computer and a phone. When it fails, the run on GitHub keeps the recording of the browser and the logs of the services, in **what-happened**.

Every pull request, and every week, also goes through security checks:

- **Security** looks for secrets, dangerous code (Semgrep), and known vulnerabilities in the libraries and Docker images. It is written here once, and the other repositories call it.
- **Attack** starts the whole system and attacks it with OWASP ZAP. `.github/zap` has what is ignored, and why.

## Microservices Architecture

### 1. **[EdgeSimPy.WEB](https://github.com/ArielMAJ/EdgeSimPy.WEB.Legacy)**

- **Language:** React Native with Expo (TypeScript)
- **Role:** The app, for browsers and phones. Creates scenarios, runs algorithms on them and replays every step.

### 2. **[EdgeSimPy.API](https://github.com/ArielMAJ/EdgeSimPy.API)**

- **Language:** Python (FastAPI)
- **Role:** Runs the EdgeSimPy simulator, exposing endpoints to run simulations. It has no algorithm of its own, as the code comes with each run. It runs in a sandbox: the `sandbox` container here, and a virtual machine for each run online.

The algorithms that come with the system are in two other repositories, which aren't services. EdgeSimPy.Orch reads both, and they run like the ones that people write:

| Repository | Algorithms | Origin |
| --- | --- | --- |
| **[EdgeSimPy.Algorithms.Own](https://github.com/ArielMAJ/EdgeSimPy.Algorithms.Own)** | Ignis, its instant version, and Ignis Next | Written for this project, without code of others |
| **[EdgeSimPy.Algorithms.GPL](https://github.com/ArielMAJ/EdgeSimPy.Algorithms.GPL)** | Thea, Argos and Faticanti, and their instant versions | The original code of their author, under the GPL-3.0 |

An algorithm of ours goes in the first one, and nothing changes in the simulator. To try a change of an algorithm here before publishing it, start `python3 -m http.server 8101` in the folder of its repository, write in `.env` the address that `.env.example` shows, and restart Orch.

### 3. **[EdgeSimPy.Logger](https://github.com/ArielMAJ/EdgeSimPy.Logger)**

- **Language:** Python (FastAPI)
- **Role:** Keeps the accounts, their limits, their algorithms with every version, the metadata of their scenarios and runs, and who can see each one.

### 4. **[EdgeSimPy.Orch](https://github.com/ArielMAJ/EdgeSimPy.Orch)**

- **Language:** Python (FastAPI)
- **Role:** Orchestrates the workflow between all microservices directly under the EdgeSimPy simulation functionality, coordinating simulation execution, logging, and user requests.

### 5. **[EdgeSimPy.WEB.BFF](https://github.com/ArielMAJ/EdgeSimPy.WEB.BFF)**

- **Language:** TypeScript (Node.js, Express, Apollo GraphQL)
- **Role:** Backend-for-Frontend (BFF) layer that exposes a unified GraphQL API for the frontend, aggregating data from the underlying microservices.

### 6. **[ARTA.SSO](https://github.com/ArielMAJ/ARTA.SSO)**

- **Language:** Python (FastAPI)
- **Role:** Handles authentication, user accounts, and token validation, providing secure access across the platform. It also has the pages of the ARTA account, which run apart in `http://localhost:3008`.

### 7. **[ARTA.Credits](https://github.com/ArielMAJ/ARTA.Credits)**

- **Language:** Python (FastAPI)
- **Role:** Keeps the credits of each account. Each simulation uses one. Other ARTA projects use it too, each one with its own key and rules.

### 8. **[ARTA.Notifications](https://github.com/ArielMAJ/ARTA.Notifications)**

- **Language:** Python (FastAPI)
- **Role:** Sends the emails of the SSO, to confirm accounts and reset passwords. Any other project can use it too.

### 9. **[ARTA.Flags](https://github.com/ArielMAJ/ARTA.Flags)**

- **Language:** Python (FastAPI)
- **Role:** Remembers which features are on and for whom: everyone, a percentage or chosen people. Admins change them in the app. Any other project can use it too.

### 10. **[EdgeSimPy.WEB.Sys](https://github.com/ArielMAJ/EdgeSimPy.WEB.Sys) (this repository)**

- **Role:** Centralized documentation for high-level overview of the EdgeSimPy web system and its components, including architecture diagrams and system design.

---

## How a run works

Scenarios and results can be large, so they go directly between the app, the storage and the simulator. The other services only pass links and metadata.

```mermaid
sequenceDiagram
  participant App
  participant BFF
  participant Orch
  participant Credits
  participant Logger
  participant API as Simulator
  participant Storage
  App->>BFF: Save scenario (login token)
  BFF->>Orch: Save its name and counts for this account
  Orch->>Logger: Store metadata
  BFF-->>App: Upload link
  App->>Storage: Scenario JSON
  App->>BFF: Start run
  BFF->>Orch: Run and the links to its files
  Orch->>Credits: Charge one credit
  Orch->>Logger: Claim the run
  Note over Orch,Credits: The credit comes back if the run can't start
  Orch->>API: Links, algorithm, steps and seed
  API->>Storage: Download scenario
  Note over API: A new process for this simulation
  API->>Storage: Upload recording and metrics
  API->>Logger: Finished, with a summary
  App->>BFF: Is it done?
  BFF-->>App: Summary and download links
  App->>Storage: Download recording
```

- **Storage** is a private Vercel Blob store in production and a volume in Docker.
- **Features** that admins turn on and off are kept by ARTA.Flags. The BFF asks it what each person has, and remembers the answer for 15 seconds. If it doesn't answer, the last answer is used, and off if there is none.
- **Emails** are one of them, and start off. When they are on, people confirm theirs before running simulations. The BFF refuses to start one until then. The links work once and expire.
- **Accounts** are checked by the BFF with ARTA.SSO on every request. Every scenario and run belongs to one account.
- **Simulations** run in separate processes, because EdgeSimPy keeps its state in globals.

---

## Assistants (MCP)

Claude, or any assistant with MCP, can use the platform for someone: create cities and algorithms, run many simulations at once and compare them. An admin turns on the feature **Assistants (MCP)**, for everyone or for chosen people, and then the address is in the page **Account** of each one. Online it is `https://interface.edgesimpy.artadevs.tech/mcp`, and in your computer, `http://localhost:5001/mcp`:

```bash
claude mcp add --transport http edgesimpy http://localhost:5001/mcp
```

The person approves each assistant in the app, only to view or also to change, and can end it in **Account**. It has their permissions, credits and limits, and never the functions of admins. How it works is in the [BFF](https://github.com/ArielMAJ/EdgeSimPy.WEB.BFF/blob/main/docs/architecture.md), and who is connected, in [ARTA.SSO](https://github.com/ArielMAJ/ARTA.SSO/blob/main/docs/architecture.md).

## Who can do what

The app is public, and so is every address on Vercel. This is what stands in the way of someone who wants to break it:

| What | Where | How |
| --- | --- | --- |
| Accounts of the whole system | Logger | `MAX_ACCOUNTS`. After that, new people are told how to ask for one, with `OWNER_CONTACT`, `OWNER_EMAIL` and `DONATION_URL` |
| Scenarios, saved runs and runs at once of each account | Logger | `MAX_SCENARIOS`, `MAX_SAVED_RUNS`, `MAX_RUNS_AT_ONCE` |
| How many runs each account can start | Credits | One credit each. Accounts begin with `STARTING_CREDITS`, and admins give more |
| Runs a day of everyone together | Logger | `MAX_RUNS_PER_DAY_OVERALL` |
| Requests, tries to log in and new accounts | BFF | Counted in Redis by address and by account |
| Large queries, or the same one many times in one request | BFF | Refused before running |
| Other sites using it from a browser | BFF | `ALLOWED_ORIGINS` |
| What assistants do for someone | BFF, SSO | Approved in the app, with tokens that change every hour. Deleting, sharing and publishing are confirmed first |
| Calling Orch, API, Logger or Credits directly | Each one | A key only the services have. On Vercel, also Deployment Protection |

Limits are decided in the database, one request of each account at a time and **before** any file is saved or simulation starts. A thousand requests at the same time get no more than one after the other. Deleting a run doesn't give its credit back.

Every service also refuses floods of requests. The BFF has the limits that people meet. The others have higher ones behind it: requests of each account, and wrong keys from each address. The SSO counts the tries to log in to each account, wherever they come from. Refunds of credits and reports of runs are never refused. Without `REDIS_URL` the BFF counts in each instance, and the other services always do.

Accounts in `ADMIN_USER_IDS`, and the ones the SSO says are admins, have no limits. They also have an **Admin page** in the app, to find people by name, email or number and give them credits, to change every limit without deploying, to turn features on for everyone, a percentage or chosen people, and to give one person a guaranteed account and limits of their own. The variables are only the first values. Your number for `ADMIN_USER_IDS` is on your account page.

CORS is not what protects the services from each other: it only tells browsers what to do, and a script ignores it. That is why they need the keys.

---

## On Vercel

Each service is its own Vercel project. These settings connect them:

| Project | Settings |
| --- | --- |
| Web | `EXPO_PUBLIC_BFF_URL` |
| BFF | `ARTA_SSO_URL`, `ARTA_SSO_API_KEY` when the SSO has many projects, `EDGE_SIM_PY_ORCHESTRATOR_URL`, `EDGE_SIM_PY_ORCHESTRATOR_KEY`, `ALLOWED_ORIGINS`, `OWNER_CONTACT`, `ADMIN_USER_IDS`, a **private Blob store** connected to the project, and `REDIS_URL`. For emails about what was shared: `NOTIFICATIONS_URL`, `NOTIFICATIONS_API_KEY`, `NOTIFICATIONS_BYPASS_SECRET`, `APP_URL` and `ADMIN_EMAILS` |
| Orch | `API_KEY`, `LOGGER_API_URL`, `LOGGER_API_KEY`, `SIMULATOR_API_URL`, `SIMULATOR_API_KEY`, `CREDITS_API_URL`, `CREDITS_API_KEY` |
| API | `API_KEY`, `LOGGER_API_URL`, `LOGGER_API_KEY` |
| SSO | `REDIS_URL` with TLS, without which nobody can log in, `PROJECTS` when it is for many, `NOTIFICATIONS_URL`, `NOTIFICATIONS_API_KEY`, and `APP_URL` with the address of the web. Without them it sends no emails, and nobody has to confirm theirs |
| Flags | `PROJECTS`, with the SHA-256 of the key of the BFF, and the same Postgres settings. The BFF has `ARTA_FLAGS_URL` and `ARTA_FLAGS_API_KEY`. Without them every feature is off |
| Notifications | `PROJECTS`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, and the same Postgres settings |
| Logger and Credits | `API_KEY` and the Postgres settings, with `DATABASE_ENABLE_CONNECTION_POOLING=false` |

A simulation there has to fit in the time limit of a function, about 4 and a half minutes with the default settings. In Docker the limit is `RUN_TIMEOUT_SECONDS`.

### Close the internal services

Orch, API, Logger, Credits, Notifications, Flags and the SSO only talk to other services. In **Settings > Deployment Protection** of each one:

1. Protect **All Deployments** with Vercel Authentication.
2. Under **Protection Bypass for Automation**, create a secret, and give it only to who calls it:

| Secret of | Goes in | As |
| --- | --- | --- |
| Orch | BFF | `EDGE_SIM_PY_ORCHESTRATOR_BYPASS_SECRET` |
| API | Orch | `SIMULATOR_BYPASS_SECRET` |
| Logger | Orch and API | `LOGGER_BYPASS_SECRET` |
| Credits | Orch | `CREDITS_BYPASS_SECRET` |
| SSO | BFF | `ARTA_SSO_BYPASS_SECRET` |
| Notifications | SSO | `NOTIFICATIONS_BYPASS_SECRET` |
| Flags | BFF | `ARTA_FLAGS_BYPASS_SECRET` |
| BFF, only in preview | Web | `EXPO_PUBLIC_BFF_BYPASS_SECRET` |

The BFF is public in production, as browsers call it. Its previews keep Vercel's **Standard Protection**, and the web previews carry its secret. That is safe because the web previews are protected too. **Never set `EXPO_PUBLIC_BFF_BYPASS_SECRET` in production**, where anyone can read it.

The web previews send it in the address, because browsers first send an `OPTIONS` request, which can't have it in a header.

Vercel then refuses everyone else before the service even runs. The services also accept **Trusted Sources**, which needs no secrets: add the project that calls each one, and leave these variables empty.

To see if they reach each other, open `/ready` in the BFF.

### Environments

| | Production | Preview |
| --- | --- | --- |
| Branch | `main` | `dev` |
| Addresses | Domain of each project | `<project>-git-dev-<team>.vercel.app` |
| Databases | Default branch in Neon | `dev` branch in Neon |
| Logins | Production SSO | `dev` deployment of the SSO, with its own database and `SECRET_KEY` |

Keys are different in each one, so one environment can't call the other.

### Regions

Each service must run in the region of its database (**Settings > Functions**). Every query crosses that distance, so with one in each continent a request takes seconds.
