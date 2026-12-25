CONTAINER_ENGINE := $(shell which podman || which docker)
COMPOSE := $(CONTAINER_ENGINE) compose

# Settings such as SSO_PATH can also come from .env
-include .env
export

.PHONY: up
up: repositories ## Build and run the whole system. Open http://localhost:5173 when it ends.
	$(COMPOSE) up --build --wait

.PHONY: repositories
repositories: ## Get the repositories of the services, at the versions that work together.
	@git submodule update --init api bff logger notifications orch web
	@for service in credits=EdgeSimPy.Credits flags=ARTA.Flags; do \
		folder=$${service%=*}; version=$$(cat $$folder.version); \
		test -d $$folder/.git || git clone --quiet https://github.com/ArielMAJ/$${service#*=}.git $$folder || exit 1; \
		cd $$folder && { git cat-file -e "$$version^{commit}" 2>/dev/null || git fetch --quiet; } \
			&& git -c advice.detachedHead=false checkout --quiet "$$version" && cd .. || exit 1; \
	done
	@test "$(SSO_PATH)" != "./login" || { \
		{ test -d login/.git || git clone --quiet https://github.com/ArielMAJ/FastAPI-backend-template.git login; } \
		&& cd login && { git cat-file -e "$$(cat ../login.version)^{commit}" 2>/dev/null || git fetch --quiet; } \
		&& git -c advice.detachedHead=false checkout --quiet "$$(cat ../login.version)"; }
	@test "$(or $(SSO_PATH),./sso)" != "./sso" || git submodule update --init sso || { \
		echo "ARTA.SSO is private. Ask for access, or set SSO_PATH to a service with the same endpoints."; exit 1; }

.PHONY: check
check: ## Use the running system from sign up to results, and say if something is wrong.
	$(COMPOSE) run --rm check

.PHONY: e2e
e2e: ## Use the app in a browser, in a new system with ADMIN_USER_IDS=1,2,3, LIMITS_MULTIPLIER=3 and SSO_PATH=./login.
	cd e2e && npm ci && npx playwright install chromium && npm test

.PHONY: logs
logs: ## Follow the logs of all services.
	$(COMPOSE) logs -f

.PHONY: reset
reset: ## Stop everything and delete all accounts, scenarios and runs.
	$(COMPOSE) down --volumes

.PHONY: down
down: ## Stop all containers.
	$(COMPOSE) down

.PHONY: up-dbs
up-dbs: ## Start all database containers.
	$(COMPOSE) up -d --force-recreate sso-db esp-db credits-db notifications-db flags-db

.PHONY: clean
clean: ## Clean project's temporary files.
	find . -name '__pycache__' -exec rm -rf {} +
	find . -name '*.pyc' -exec rm -f {} +
	find . -name '*.log' -exec rm -f {} +

.DEFAULT_GOAL := help
help:
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sed 's/Makefile://g' | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-30s\033[0m %s\n", $$1, $$2}'
