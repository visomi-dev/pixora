# Releasing Pixora

Michael publishes the reviewed Pixora library from `main` using the manual **Release Pixora** workflow. The first alpha, `1.0.0-alpha.0`, is not on npm yet and its API can still change. [Run it from the repository](../apps/web/docs/guides/installation.md#set-up-the-repository). The Nx project is `core`. The release workflow publishes alphas from `dist/libs/core` under the npm dist-tag `next`.

## One-time setup

1. In GitHub, create an environment named `npm-release` and restrict deployments to the `main` branch. Set its `PIXORA_RELEASE_ACTOR` configuration variable to Michael's GitHub login. If tag rules apply, ensure the workflow can create `pixora@*` tags. [GitHub environment settings](https://docs.github.com/en/actions/reference/workflows-and-actions/deployments-and-environments)
2. In the `pixora` package settings on npmjs.com, add a GitHub Actions trusted publisher. Set the owner to `visomi-dev`, repository to `pixora`, workflow filename to `release.yml`, and environment to `npm-release`. Enable **Allow npm publish** for direct publishing. The workflow uses OIDC and provenance with the GitHub-hosted runner. [npm trusted publishing setup](https://docs.npmjs.com/trusted-publishers/)

## Prepare and publish

1. Review `libs/core/package.json` and `libs/core/CHANGELOG.md` in a pull request. This makes the exact version and release notes reviewable before publishing. Merge the approved PR to `main`.
2. In GitHub Actions, open **Release Pixora**, choose **Run workflow** on `main`, and leave **dry-run** checked. Confirm the source version, the `next` tag, and the built package contents in the log.
3. From the same commit on `main`, Michael dispatches **Release Pixora** again with **dry-run** unchecked. The job checks the library, builds it, and publishes the reviewed version to npm with provenance. After publishing succeeds, the workflow pushes only the `pixora@{version}` Git tag for that commit.
4. Confirm `pixora@next` resolves to the reviewed version on npm and that the matching Git tag exists. If publishing succeeds but pushing the tag fails, fix the tag permission and rerun the original workflow so it can tag the original commit.

## Prepare the next alpha

After the first alpha is published, use the release PR branch to run the Nx versioning subcommand to increment the alpha on disk and generate the changelog from commits since the previous release tag. Substitute the actual previous tag for `pixora@1.0.0-alpha.0`.

```sh
pnpm nx release version prerelease --preid=alpha --git-commit=false --git-tag=false --stage-changes=false
version=$(node -p 'require("./libs/core/package.json").version')
pnpm nx release changelog "$version" --from=pixora@1.0.0-alpha.0 --git-commit=false --git-tag=false --git-push=false --stage-changes=false
```

Review the generated changes before opening the pull request. To preview the package locally after editing the version and changelog, run the same dry run as the workflow.

```sh
pnpm nx build core
version=$(node -p 'require("./libs/core/package.json").version')
pnpm nx release "$version" --preid=alpha --dry-run --yes
```
