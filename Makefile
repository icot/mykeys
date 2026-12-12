# MyKeys build targets. `make` lists them.
#
# Signing is manual: xcodebuild gets the Apple Development certificate from
# the login keychain and the team below, so no Xcode account or provisioning
# profile is involved. Override on the command line, e.g.
#   make app TEAM=ABCDE12345 IDENTITY="Apple Development: Someone (XXXXXXXXXX)"
# The same values are in the Xcode project for builds started from Xcode.

TEAM        ?= 4R2MAFWN93
IDENTITY    ?= Apple Development
CONFIG      ?= Debug
INSTALL_DIR ?= $(HOME)/Applications
PORT        ?= 8000

PROJECT     := xcode/MyKeys/MyKeys.xcodeproj
SCHEME      := MyKeys
DERIVED     := build/xcode
APP          = $(DERIVED)/Build/Products/$(CONFIG)/MyKeys.app
APPEX        = $(APP)/Contents/PlugIns/MyKeys Extension.appex

SIGNING      = CODE_SIGN_STYLE=Manual \
               "CODE_SIGN_IDENTITY=$(IDENTITY)" \
               DEVELOPMENT_TEAM=$(TEAM) \
               PROVISIONING_PROFILE_SPECIFIER=

# V=1 shows full xcodebuild output.
QUIET        = $(if $(V),,-quiet)
XCODEBUILD   = xcodebuild -project $(PROJECT) -scheme $(SCHEME) -configuration $(CONFIG) \
               -destination "platform=macOS,arch=$(shell uname -m)" \
               -derivedDataPath $(DERIVED) $(QUIET)

.DEFAULT_GOAL := help
.PHONY: help deps build watch typecheck test e2e e2e-setup check icons app run release install \
        verify xcode serve clean distclean

help: ## List targets
	@awk 'BEGIN {FS = ":.*## "} /^[a-zA-Z0-9_-]+:.*## / {printf "  \033[36m%-10s\033[0m %s\n", $$1, $$2}' $(MAKEFILE_LIST)
	@echo
	@echo "  Variables: TEAM=$(TEAM) IDENTITY=\"$(IDENTITY)\" CONFIG=$(CONFIG) INSTALL_DIR=$(INSTALL_DIR) V=1"

node_modules: package.json package-lock.json
	npm ci
	@touch node_modules

deps: node_modules ## Install npm dev dependencies

build: node_modules ## Bundle src/ into extension/dist/
	node build.mjs

watch: node_modules ## Rebuild extension/dist/ on every change
	node build.mjs --watch

typecheck: node_modules ## Type-check all TypeScript
	npx tsc -p .

test: node_modules ## Unit tests
	node --test 'test/**/*.test.ts'

e2e-setup: node_modules ## Download Playwright's WebKit (once, ~85 MB)
	npx playwright install webkit

e2e: build ## End-to-end tests in Playwright's WebKit
	node --test 'test/e2e/*.e2e.ts'

check: typecheck test e2e ## typecheck + test + e2e

icons: node_modules ## Render assets/*.svg to the extension and app icon PNGs (needs e2e-setup)
	node scripts/render-icons.ts

app: build ## Build and sign MyKeys.app (CONFIG=Debug by default)
	$(XCODEBUILD) build $(SIGNING)
	@echo "Built $(APP)"

run: app ## Build, then open the app so Safari registers the new extension build
	open "$(APP)"

release: ## Build a signed Release app
	$(MAKE) app CONFIG=Release

install: ## Copy a Release build to INSTALL_DIR and register it with Safari
	$(MAKE) app CONFIG=Release
	mkdir -p "$(INSTALL_DIR)"
	rm -rf "$(INSTALL_DIR)/MyKeys.app"
	ditto "$(DERIVED)/Build/Products/Release/MyKeys.app" "$(INSTALL_DIR)/MyKeys.app"
	open "$(INSTALL_DIR)/MyKeys.app"
	@echo "Installed $(INSTALL_DIR)/MyKeys.app. Run 'make clean' so Safari doesn't also see the copy in build/."

verify: ## Check the app's and extension's code signatures
	codesign --verify --deep --strict --verbose=2 "$(APP)"
	@codesign -dv "$(APPEX)" 2>&1 | grep -E '^(Identifier|TeamIdentifier)='

xcode: ## Open the Xcode project
	open $(PROJECT)

serve: ## Serve test/fixtures at http://localhost:8000/page.html (PORT=8000)
	python3 -m http.server $(PORT) -d test/fixtures

clean: ## Remove extension/dist and build/
	rm -rf extension/dist build

distclean: clean ## clean, plus node_modules
	rm -rf node_modules
