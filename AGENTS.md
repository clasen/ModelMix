# Repository Guidelines

## Project Overview

ModelMix is a TypeScript Node.js library, published as compiled CommonJS, for LLM providers, fallback chains, rate limiting, templates, multimodal requests, and MCP tools. Consumers run it on Node or Bun; the repository itself is developed with Bun.

## Project Structure & Module Organization

- `src/index.ts` owns the public API and the execution pipeline; `src/types.ts` holds the public types. Declarations are generated into `dist/`.
- `src/lib/providers/` holds the `Mix*` provider classes, which never depend on `ModelMix`. Providers declare `static apiKeyEnv`, `apiKeyName`, and `family`.
- `src/lib/model-registry.ts` is the single source for model shortcuts, their provider routes, and `mix` defaults; `src/index.ts` generates the fluent methods and `chain()` validates against it.
- Helper modules in `src/` isolate effort mapping, schemas, HTTP, multipart, and MCP behavior; `src/lib/` holds the remaining internals (API key checks, debug formatting, templates, token usage).
- `test/*.test.js` contains `bun test` suites that run against `dist/`; `test/live*.js` call real providers and only run by explicit path; fixtures and setup live under `test/`. Plugins under `plugins/` are still JavaScript.
- `dist/` is generated and ignored by git; `.npmignore` keeps it in the published package.
- `demo/` holds examples and a separate npm manifest; `skills/modelmix/` contains the published skill.
- `node_modules/` is generated and ignored. Update `bun.lock` only through Bun.

## Build, Test, and Development Commands

- `bun install` installs locked root dependencies.
- `bun run build` typechecks `src/` and compiles it to `dist/`. Relative imports stay external so each source file gets its own CommonJS module; `plugins/` and consumers load some of them directly.
- `bun run test` builds and runs every mocked suite in parallel, without live-provider coverage.
- `bun test fallback` runs the suites whose path matches; add `--watch` to re-run when a suite or `dist/` changes, and run `bun run build` after editing `src/`. `test/setup.js` builds before the first run.
- `bun check` typechecks, `bun lint` lints, and `bun fmt` formats; settings live in `bunfig.toml`. The existing code is not formatted yet, so do not run `bun fmt` over files a task does not touch.
- `bun run test:live` and `bun run test:live.mcp` require real credentials, may incur costs, and must be reported separately.

Do not add tooling or dependencies without approval.

## Coding Style & Naming Conventions

Use strict TypeScript with ES `import`/`export`, four-space indentation, semicolons, single quotes, `camelCase`, and `PascalCase` classes. Avoid enums, namespaces, and parameter properties; prefer `unknown` over `any` at boundaries. Keep provider behavior in `Mix*` classes. Public shortcut changes must update implementation, declarations, tests, docs, demos, and the skill together. Add aliases only with approval.

## Testing Guidelines

Use `bun test`, Chai, Sinon, and Nock. Name regression files `*.test.js`; reproduce bugs before fixing them. Offline tests must not depend on order or real keys. Prefer instance seams such as `_choiceRandom()` over global stubs.

## Configuration & Security

There is no configuration module: callers pass policy through `ModelMix.new({ config, options })`; credentials come from environment variables. Never commit `.env` files, credentials, secret payloads, or unrequested defaults.

## Commit & Pull Request Guidelines

History favors short imperative subjects, commonly `feat:`, `fix:`, or `chore:`. Keep commits scoped and do not commit unless requested. Pull requests should explain behavior and compatibility impact, link issues, and list exact test commands and results; include screenshots only for visible changes.

## Domain & Contributor Conventions

A **provider** is an API backend, a **model shortcut** is a fluent method, and a **fallback chain** is ordered. Write code and docs in English; reply in the contributor's language.
