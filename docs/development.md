# Local development

Install the workspace dependencies with `pnpm install --frozen-lockfile`. Node and pnpm versions are defined in `.node-version` and the root package's `devEngines`.

Run `pnpm dev` from the workspace root to start the documentation preview at <http://127.0.0.1:4321/docs/> and the Lantern Harbor Vite server at <http://127.0.0.1:5173/>. The docs preview builds the site and embeds the Lantern Harbor production build. Run either app on its own with `pnpm nx serve web-docs` or `pnpm nx serve web-lantern-harbor`.

Use `pnpm ports` to list the ports or pass the app name to print one port. Set `DEV_PORT_BASE` to assign consecutive ports to docs and Lantern Harbor, in that order. The VS Code browser launch configurations use the default ports.

Use Nx to run the same project checks as CI.

```sh
pnpm nx run-many -t lint typecheck typecheck-tests build test-ci
```
