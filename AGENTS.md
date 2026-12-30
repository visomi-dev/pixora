# Repository working agreement

## Scope and simplicity

- Work on the requested step. A review or recommendation authorizes inspection. Implementation, commits, pushes, and publishing each require the corresponding task scope.
- Prefer the smallest understandable change that satisfies the complete requirement. Reuse existing patterns and add dependencies or abstractions when they serve a current need.
- Preserve existing behavior during structural refactors. Keep unrelated changes and reference repositories intact.
- Write code, comments, documentation, and development artifacts in English. Use comments to explain intent or constraints that the code does not make clear.
- Verify the relevant behavior and report the checks actually run and their limits.

## Workspace layout

- Put apps in `apps/<platform>/<name>` and name their Nx projects `<platform>-<name>`. Use `web` for web apps and `desktop` for future Electron apps.
- Put native apps in `apps/native/<name>` and name their Nx projects `native-<name>`.
- Put queue workers in `apps/jobs/<name>` and name their Nx projects `jobs-<name>`.
- Put libraries in `libs/<name>` or `libs/<scope>/<name>`.
- Use `@nx/web:application` with Vite for browser games and `@nx/js:library` for TypeScript libraries. Use `@nx/node:application` with Rolldown for Node applications. Use inferred targets where available. Keep Playwright projects alongside the apps they exercise and configure Astro targets in `project.json`. See the [generator commands](docs/development.md#project-generators).

## Web deployment

- Serve all Pixora web apps through `web-gateway` at `pixora.visomi.dev`. The marketing site uses `/`, docs use `/docs/`, and Lantern Harbor uses `/play/`.
- Serve Socket.IO in the gateway process at `/socket.io/`. Run `pnpm dev` for the local gateway and worker with live reload, or `pnpm dev:compose up -d` to run them in containers. Use `pnpm ports` to list the ports. Michael manages Railway deployments. See [the deployment architecture](docs/architecture.md#web-deployment).
- Run local Redis on viserver only via rootless `podman compose` with a unique project name, isolated volumes and network, and loopback-only host ports. See [local Redis development](docs/development.md#redis).

## Releases

- Review the Pixora version in `libs/core/package.json` and its conventional-commit changelog in a pull request.
- The manual **Release Pixora** workflow defaults to a dry run. From `main`, users with GitHub write access can stage the tarball with provenance. Michael approves the stage on npm with 2FA, then a second live dispatch creates the Git tag and GitHub prerelease from the published artifact. Follow the [release procedure](docs/releasing.md).

## Architecture and runtime boundaries

- PixiJS renders. Pixora provides the structure for building games with signals and game objects.
- Expose the public API only through `libs/core/src/index.ts`. Import internal implementation files directly.
- Import PixiJS names from `pixora` in game and app code. Import PixiJS subpaths from `pixi.js` and keep `pixi.js` installed as a peer.
- Give every subscription and listener an owning disposable scope that releases it when disposed.
- Test every public behavior through the public API.
- Keep the ESM output, declarations, and package exports in agreement.
- Use the public `pixora` and `pixora/3d` entries when an app consumes the library. Restrict cross-project test fixtures to tests.
- Link local packages with pnpm `workspace:*` dependencies and TypeScript project references. Use the `@pixora/source` export condition for workspace builds. Run `pnpm nx sync` after changing project dependencies and commit the updated references.

## TypeScript

- Use strict types. Prefer inference when the type is clear, and use `unknown` for values with an uncertain type.
- Define object shapes with `type` and keep imports at the top of each file. Mark type-only imports with `import type` or an inline `type` specifier.
- Use kebab-case filenames, with `.spec.ts` for tests. Prefix intentionally unused variables and parameters with `_`.
- Group imports with external dependencies first and relative imports after a blank line. Omit JavaScript and TypeScript file extensions from relative module imports and exports. Keep extensions such as `.json`, `.css`, `.astro`, `.mjs`, `.cjs`, `.mts`, and `.cts`.

## Odin

- Use the pinned Odin compiler and `tools/odin-lint/strict-odin.sh` for checks, tests and builds. Keep strict compiler vetting enabled.
- Use `libs/odin/test_support` for Odin tests that create scopes, objects, apps or scenes so AddressSanitizer sees individual heap frees and the tests still report leaks.
- Pixora's Odin API follows the TypeScript API using Odin procedures and explicit scopes. Keep reactive state in stores made of structs of signals. Pass each scene its dependencies explicitly. Use signals for discrete changes and tweens, and use flat values for state that moves every frame.
- Use snake_case for files, packages, procedures, variables, parameters and fields, Ada_Case for types and enum members, and SCREAMING_SNAKE_CASE for constants. Use domain-specific file and folder names.
- Limit lines to 120 columns with a tab width of 2. Exempt URLs and string literals as in ESLint. Limit files to 500 lines excluding blanks and comments. Limit procedures to 5 parameters, 3 levels of control nesting and complexity 15, counting Odin branches and error shortcuts.
- Use early returns when a conditional wraps the rest of a procedure. Avoid redundant returns, else after a return, lone conditionals in else blocks, nested ternaries and negated conditions with two branches. Follow the ESLint limits on mixed logical groups and callback nesting. Pad declarations, import blocks, procedures, conditionals and returns as in the workspace's ESLint rules.
- Keep `defer` next to the declaration or setup it cleans up. Leave a blank line after the declaration group.
- Group core/base/vendor imports, then other collections, then relative imports. Separate groups with a blank line. Keep `libs/odin` independent of apps. Only `libs/odin/desktop` and app desktop packages may import `vendor:sdl3` and `vendor:OpenGL`. Keep `libs/odin/src` platform-free with core, base and vendor:stb dependencies. App `src` packages may not import desktop packages.
- Document public library declarations with a comment that adds information. Remove unused private procedures. For a necessary exception, put `// odin-lint-disable-next-line <rule> -- <reason>` immediately above the diagnostic line.
- Run `pnpm nx run <project>:odin-check`, `odin-lint` or `odin-test` locally for the Odin projects with those targets. `odin-lint` checks formatting with `odinfmt` from OLS `dev-2026-12` and lints the shared browser scripts. The `odin` project covers `src`, `desktop` and `web`. `odin-test` uses AddressSanitizer for the native suites. Lantern Harbor and Workbench use `libs/odin/app.sh` for compiler checks and browser and Linux builds.
- On Windows x64, build Lantern Harbor and Workbench through `odin-build-windows` with the pinned Odin SDK and MSVC. CI packages selected apps in `pixora-odin-windows` and uses software OpenGL and dummy audio, so verification of hardware GPUs, speakers, and real display scaling needs a Windows desktop.
- Build Android APKs only in GitHub Actions. The Android CI job uses both apps’ `odin-build-android` targets, builds the shared Kotlin project, and uploads debug-signed APKs in `pixora-odin-android`. The x86_64 emulator checks rendering, touch, lifecycle and Back. Use real phones to verify 60 fps, speakers and vendor GPU drivers.
- Pre-commit formats and lints staged Odin files. Pre-push checks and lints affected Odin projects with the pinned tools. CI runs the headless tests, the selected apps’ `odin-smoke-linux` targets, and the browser suites. See [Lantern Harbor](apps/native/lantern-harbor/README.md) and [Workbench](apps/native/workbench/README.md) for local commands and dependencies.

## Privacy and evidence

- Use synthetic fixtures for tests and examples. Inspect logs and reports for secrets and private data before sharing them.
- Keep documentation lookup queries free of credentials, private data, and proprietary code.
- Use only allowlisted fields and controlled values in traces and logs.
- Never record bodies, credentials, cookies, tokens, IP addresses, user agents, user or player identifiers (including hashes), raw URLs or query strings, room names, job payloads, Redis keys, or raw exception messages or stacks in telemetry.
- Generate random correlation IDs scoped to a single operation. Treat client-supplied IDs as untrusted and do not use them for correlation.
- Require an explicit capture policy for new instrumentation or exporters.

## Skill selection

- Choose skills that apply to the current task. Check installed versions, actual configuration, and resolved Nx targets before copying commands or examples.
- Use Nx for project tasks and keep lint-staged commands scoped to staged files.

## Code and documentation lookup

- Start with Codegraph's `codegraph_explore` for indexed code, its dependencies, and related tests. Read source files directly when the index is unavailable or more detail is needed.
- Use the `find-docs` skill for external library, SDK, and CLI documentation. Match the installed version and verify examples against actual configuration.
- Use ripgrep for exact text and repository Markdown.

<!-- nx configuration start-->
<!-- Leave the start & end comments to automatically receive updates. -->

## General Guidelines for working with Nx

- For navigating/exploring the workspace, invoke the `nx-workspace` skill first - it has patterns for querying projects, targets, and dependencies
- When running tasks (for example build, lint, typecheck, test, etc.), always prefer running the task through `nx` (i.e. `nx run`, `nx run-many`, `nx affected`) instead of using the underlying tooling directly
- Prefix nx commands with the workspace's package manager (e.g., `pnpm nx build`, `npm exec nx test`) - avoids using globally installed CLI
- You have access to the Nx MCP server and its tools, use them to help the user
- For Nx plugin best practices, check `node_modules/@nx/<plugin>/PLUGIN.md`. Not all plugins have this file - proceed without it if unavailable.
- NEVER guess CLI flags - always check nx_docs or `--help` first when unsure

## Scaffolding & Generators

- For scaffolding tasks (creating apps, libs, project structure, setup), ALWAYS invoke the `nx-generate` skill FIRST before exploring or calling MCP tools

## When to use nx_docs

- USE for: advanced config options, unfamiliar flags, migration guides, plugin configuration, edge cases
- DON'T USE for: basic generator syntax (`nx g @nx/js:library`), standard commands, things you already know
- The `nx-generate` skill handles generator discovery internally - don't call nx_docs just to look up generator syntax

<!-- nx configuration end-->
