# Releasing Pixora

The manual **Release Pixora** workflow stages the reviewed `pixora` prerelease (`1.0.0-alpha.N` or `1.0.0-beta.N`) from `main` with provenance. Anyone with write access to `visomi-dev/pixora` can run the workflow to stage it. Michael, the npm package owner, approves it with 2FA. Keep npm publish access limited to the owner because npm also lets other maintainers with publish access approve stages.

The workflow builds Nx project `core` into `dist/libs/core` and stages its tarball under the npm dist-tag `next`. Review `libs/core/package.json` and `libs/core/CHANGELOG.md` in the release PR and merge it to `main` before running the workflow.

## Release steps

Run the npm CLI commands below outside the Pixora workspace root, which requires pnpm.

1. **Create the GitHub environment once.** In `visomi-dev/pixora`, go to **Settings → Environments → New environment**. Enter `npm` and click **Configure environment**. Under **Deployment branches and tags**, choose **Selected branches and tags**, click **Add deployment branch or tag rule**, choose **Branch**, enter `main`, and click **Add rule**. This should be the only branch or tag rule for the environment. [GitHub environment setup](https://docs.github.com/en/actions/how-tos/deploy/configure-and-manage-deployments/manage-environments)
2. **Set up a stage-only trusted publisher for the existing `pixora` npm package.** In a terminal signed in as the npm owner, use npm CLI 11.15.0 or newer and Node 22.14.0 or newer. Run these commands and complete the 2FA prompt. The list should show the repository, workflow, environment, and stage-publish permission.

   ```sh
   npm trust github pixora --file release.yml --repo visomi-dev/pixora --env npm --allow-stage-publish
   npm trust list pixora
   ```

   For the web setup, open the [pixora package](https://www.npmjs.com/package/pixora) and go to **Settings → Trusted Publisher**. Choose **GitHub Actions** and enter organization `visomi-dev`, repository `pixora`, workflow filename `release.yml`, and environment `npm`. Save with stage publishing enabled and both direct publishing and dist-tag management unchecked. [npm trusted publishers](https://docs.npmjs.com/trusted-publishers/) · [npm trust CLI](https://docs.npmjs.com/cli/v11/commands/npm-trust/)

3. **Run the dry run.** In GitHub, go to **Actions → Release Pixora → Run workflow**, select `main`, and leave **dry-run** checked. Confirm the version, `next` dist-tag, `pixora@{version}` Git tag, and tarball contents in the job log.
4. **Stage the prerelease.** Dispatch **Release Pixora** from `main` with **dry-run** unchecked. The workflow verifies and packs the package, then uploads that tarball with provenance and the `next` dist-tag. Find the stage ID in the workflow summary. A repeat dispatch while approval is pending can report a version conflict because npm reserves the version as soon as it is staged. Use the existing stage for review. [npm stage CLI](https://docs.npmjs.com/cli/v11/commands/npm-stage/)
5. **Review and approve with 2FA.** On npmjs.com, open **Staged Packages**, review the `pixora` version and its `next` tag, then click **Approve** when validation finishes. From a terminal, `npm stage list pixora` finds the stage ID, `npm stage view <stage-id>` shows its details, and `npm stage approve <stage-id>` prompts for 2FA and makes the version public. [npm staged publishing](https://docs.npmjs.com/staged-publishing/)
6. **Create the Git tag and GitHub prerelease.** Dispatch **Release Pixora** again from `main` with **dry-run** unchecked. Keep the approved version in the manifest on `main` until this finishes. The workflow checks the registry provenance and tarball integrity, creates `pixora@{version}` at the commit that staged the package, and attaches the npm tarball to the GitHub prerelease with that version's changelog notes. If GitHub rejects tag creation, check the rules for `pixora@*` and dispatch again after correcting access.
7. **Verify the release.** Run `npm view pixora@next version` and `npm dist-tag ls pixora` to confirm that `next` resolves to the approved prerelease. Check the matching tag, changelog notes, and attached tarball on GitHub. Users can install the prerelease with `npm install pixora@next pixi.js@^8.24.0`. [npm dist-tags](https://docs.npmjs.com/cli/v11/commands/npm-dist-tag/)

## Prepare the next prerelease

Finish the current release before bumping the version on `main`. On the next release PR branch, use `--preid=beta` to advance the beta version. This example bumps `1.0.0-beta.0` to `1.0.0-beta.1` and generates the changelog from the previous release tag. Use the previous release's tag for each later bump.

```sh
pnpm nx release version prerelease --preid=beta --git-commit=false --git-tag=false --git-push=false --stage-changes=false
version=$(node -p 'require("./libs/core/package.json").version')
pnpm nx release changelog "$version" --from='pixora@1.0.0-beta.0' --git-commit=false --git-tag=false --git-push=false --stage-changes=false
```

Review the generated manifest and changelog before opening the PR. Edit the release entry for npm users, put any upgrade notes first, and use an exact `## <version>` heading so the workflow can extract the notes. When the release status or installation advice changes, review these places for matching updates.

- The release status and `next` tag notice in the [repository README](../README.md) and [npm package README](../libs/core/README.md).
- The license note, installation blurb, and production-use FAQ answer in both English and Spanish in the [marketing site copy](../apps/web/site/src/landing-copy.ts).
- The release status and `next` tag notice on the [docs homepage](../apps/web/docs/src/pages/index.astro) and in the [installation guide](../apps/web/docs/guides/installation.md), including the installation guide description. Update the release status in [llms.txt](../apps/web/docs/src/pages/llms.txt.ts) and [llms-full.txt](../apps/web/docs/src/pages/llms-full.txt.ts).
- The matching expectations and test names in the [site E2E test](../apps/web/site/e2e/site.spec.ts), [docs E2E test](../apps/web/docs-e2e/src/docs.spec.ts), and [landing-copy test](../apps/web/site/test/landing-copy.spec.ts).

To preview the package contents before merging, build and pack locally with pnpm.

```sh
pnpm nx build core
version=$(node -p 'require("./libs/core/package.json").version')
pack_dir=$(mktemp -d)
pnpm --dir dist/libs/core pack --pack-destination "$pack_dir"
tar -tzf "$pack_dir/pixora-$version.tgz"
```

After merging, start at step 3.
