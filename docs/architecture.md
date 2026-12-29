# Architecture

From the outside to the inside, in the levels of the [C4 model](https://c4model.com). A change that makes one of these
diagrams wrong also changes the diagram, in the same pull request.

Each service has a page like this one with what is inside of it. The links are in [Containers](#2-containers).

## 1. Context

```mermaid
flowchart LR
    person(["Person<br/><i>designs a city and simulates it</i>"])
    admin(["Admin<br/><i>credits, limits, features, approvals</i>"])
    system["EdgeSimPy.WEB<br/><i>app and its services</i>"]
    mail["Mail server<br/><i>any SMTP</i>"]
    papers["Crossref, DataCite, OpenAlex<br/><i>details of papers</i>"]
    assistant["Assistant<br/><i>Claude, or another one with MCP</i>"]
    person -->|"uses, in a browser or phone"| system
    person -->|asks| assistant
    assistant -->|"acts for the person who approved it"| system
    admin -->|uses| system
    system -->|"confirmations, new passwords, what was shared"| mail
    system -->|"title, authors and abstract from a DOI"| papers
    mail -->|emails| person
```

## 2. Containers

What the app asks for goes through the BFF. It asks the ARTA services, which any project can use, about the person:

```mermaid
flowchart LR
    person(["Person"]) --> web["App<br/><i>React Native, Expo</i>"]
    web -->|GraphQL| bff["BFF<br/><i>Node.js, Express, Apollo</i>"]
    assistant["Assistant"] -->|"MCP, OAuth"| bff
    bff -->|"counts of requests"| redis[("Redis")]
    bff -->|"who is it?"| sso["ARTA.SSO<br/><i>FastAPI</i>"]
    bff -->|"which features are on?"| flags["ARTA.Flags<br/><i>FastAPI</i>"]
    bff -->|"what was shared"| notifications["ARTA.Notifications<br/><i>FastAPI</i>"]
    sso -->|"links to confirm and reset"| notifications
    sso -->|"which logins work"| redis2[("Redis")]
    sso --> ssodb[("PostgreSQL<br/><i>accounts, connected assistants</i>")]
    flags --> flagsdb[("PostgreSQL<br/><i>changes of flags</i>")]
    notifications --> notificationsdb[("PostgreSQL<br/><i>what was sent</i>")]
    notifications --> mail["Mail server"]
    person -->|"ARTA account"| site["Site of the ARTA account<br/><i>the code of ARTA.SSO</i>"]
    site --> ssodb
    site --> redis2
    site --> notifications
```

The accounts of EdgeSimPy are only of EdgeSimPy. An ARTA account is another one, for the apps that accept it.

And it asks Orch for everything about scenarios, algorithms and runs:

```mermaid
flowchart LR
    web["App"] -->|GraphQL| bff["BFF"]
    bff --> orch["Orch<br/><i>FastAPI</i>"]
    orch --> credits["Credits<br/><i>FastAPI</i>"]
    orch --> logger["Logger<br/><i>FastAPI</i>"]
    orch -->|"starts runs"| api["API, the simulator<br/><i>FastAPI, EdgeSimPy</i>"]
    credits --> creditsdb[("PostgreSQL<br/><i>credits</i>")]
    logger --> loggerdb[("PostgreSQL<br/><i>scenarios, runs, algorithms</i>")]
    api -->|"how each run goes"| logger
    api -->|"code of the algorithm"| sandbox["Sandbox<br/><i>one machine for each run</i>"]
    api -->|"scenario and results"| storage[("Storage<br/><i>private Vercel Blob</i>")]
    web -->|"scenarios and results, with links that expire"| storage
```

| Container | What it answers for | Inside of it |
| --- | --- | --- |
| App | What people see and touch | [EdgeSimPy.WEB.Legacy](https://github.com/ArielMAJ/EdgeSimPy.WEB.Legacy/blob/main/docs/architecture.md) |
| BFF | The only door from the internet: login, limits, links to files | [EdgeSimPy.WEB.BFF](https://github.com/ArielMAJ/EdgeSimPy.WEB.BFF/blob/main/docs/architecture.md) |
| Orch | The order of the steps of a run | [EdgeSimPy.Orch](https://github.com/ArielMAJ/EdgeSimPy.Orch/blob/main/docs/architecture.md) |
| Logger | What belongs to each account, who sees it, and the limits | [EdgeSimPy.Logger](https://github.com/ArielMAJ/EdgeSimPy.Logger/blob/main/docs/architecture.md) |
| Credits | What each account can spend | [ARTA.Credits](https://github.com/ArielMAJ/ARTA.Credits/blob/main/docs/architecture.md) |
| API | Running the simulations | [EdgeSimPy.API](https://github.com/ArielMAJ/EdgeSimPy.API/blob/main/docs/architecture.md) |
| Site of the ARTA account | Its pages: sign up, log in, and the login of other apps | [ARTA.SSO](https://github.com/ArielMAJ/ARTA.SSO/blob/main/docs/architecture.md) |
| ARTA.SSO | Accounts and logins | [ARTA.SSO](https://github.com/ArielMAJ/ARTA.SSO/blob/main/docs/architecture.md) |
| ARTA.Flags | Features that are on, and for whom | [ARTA.Flags](https://github.com/ArielMAJ/ARTA.Flags/blob/main/docs/architecture.md) |
| ARTA.Notifications | Emails | [ARTA.Notifications](https://github.com/ArielMAJ/ARTA.Notifications/blob/main/docs/architecture.md) |

No two services share a database. Each internal service only accepts its callers, each one with its own key.

## 3. How a run works

Files can be large, so they go straight between the app, the storage and the simulator. The steps are in
[How a run works](../README.md#how-a-run-works).

## 4. In your computer and online

`docker compose` starts the same services, with these differences:

| | In your computer | Online |
| --- | --- | --- |
| Services | Containers | A Vercel project for each one |
| Databases | A PostgreSQL container for each one | Neon |
| Storage | A folder that the BFF serves | Private Vercel Blob |
| Code of people | One container without network | A virtual machine without network for each run |
| Emails | Mailpit, which sends none | SMTP |
| Runs | In the background | Before the request ends, as an instance stops after it |

## 5. From a change to production

```mermaid
flowchart LR
    service["Pull request in a service"] -->|"starts everything with Docker"| check{"Browser tests"}
    here["Pull request here"] --> check
    check -->|pass| dev
    dev -->|"release pull request"| main
    main --> tag["Tag and GitHub release"]
    main -->|"in each service"| vercel["Vercel"]
```

The browser tests and the security checks are written here once, and the services call them.
