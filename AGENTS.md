# Repository working agreement

## Scope and simplicity

- Work on the requested step. A review or recommendation authorizes inspection. Implementation, commits, pushes, and publishing each require the corresponding task scope.
- Prefer the smallest understandable change that satisfies the complete requirement. Reuse existing patterns and add dependencies or abstractions when they serve a current need.
- Preserve existing behavior during structural refactors. Keep unrelated changes and reference repositories intact.
- Write code, comments, documentation, and development artifacts in English. Use comments to explain intent or constraints that the code does not make clear.
- Verify the relevant behavior and report the checks actually run and their limits.

## Workspace layout

- Put apps in `apps/<platform>/<name>` and name their Nx projects `<platform>-<name>`. Use `web` today and `desktop` for future Electron apps.
- Put libraries in `libs/<name>` or `libs/<scope>/<name>`.

## Web deployment

- Serve all Pixora web apps through `web-gateway` at `pixora.visomi.dev`. The marketing site uses `/`, docs use `/docs/`, and Lantern Harbor uses `/play/`.
- Run `pnpm nx serve web-gateway` for a local preview of all three routes. Michael deploys the gateway to Railway. See [the deployment architecture](docs/architecture.md#web-deployment).

## Releases

- Review the Pixora version in `libs/core/package.json` and its conventional-commit changelog in a pull request.
- Only Michael dispatches a live release from `main`. The manual workflow defaults to a dry run and is the only place that publishes the library and pushes its release tag. Follow the [release procedure](docs/releasing.md).

## Pixora architecture

- PixiJS renders. Pixora provides the structure for building games with signals and game objects.
- Expose the public API only through `libs/core/src/index.ts`. Import internal implementation files directly.
- Give every subscription and listener an owning disposable scope that releases it when disposed.
- Test every public behavior through the public API.
- Keep the ESM output, declarations, and package exports in agreement.

## TypeScript

- Use strict types. Prefer inference when the type is clear, and use `unknown` for values with an uncertain type.
- Define object shapes with `type` and keep imports at the top of each file. Mark type-only imports with `import type` or an inline `type` specifier.
- Use kebab-case filenames, with `.spec.ts` for tests. Prefix intentionally unused variables and parameters with `_`.
- Group imports with external dependencies first and relative imports after a blank line. Omit JavaScript and TypeScript file extensions from relative module imports and exports. Keep extensions such as `.json`, `.css`, `.astro`, `.mjs`, `.cjs`, `.mts`, and `.cts`.

## Privacy and evidence

- Use synthetic fixtures for tests and examples. Inspect logs and reports for secrets and private data before sharing them.
- Keep documentation lookup queries free of credentials, private data, and proprietary code.

## Code and documentation lookup

- Use Codegraph to trace indexed code and related tests. Read source files directly when the index is unavailable or more detail is needed.
- Use the `find-docs` skill for external library, SDK, and CLI documentation. Match the installed version and verify examples against actual configuration.
- Use only the skills that apply to the current task. Run project tasks through Nx and keep file-scoped lint-staged commands scoped to their files.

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
