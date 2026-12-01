# Profile system

## Overview

Common profile for `valeriandecarvalho/valeriandecarvalho` on GitHub and GitLab. This is not the personal website source code. English and French, light and dark themes, local toolbox assets, website and social links.

## Repository structure

```text
.github/workflows/ci.yml
.gitlab/workflows/ci.yml
assets/brand/
assets/links/
assets/toolbox/
docs/README.md
scripts/validate.mjs
scripts/generate.mjs
scripts/publish.mjs
scripts/synchronize.mjs
README.md
```

## Branches and identities

Each branch is a single root commit. Exact commit messages: `main commit`, `dev commit`, `output commit`. GitHub author and committer use `github@valeriandecarvalho.com`; GitLab uses `gitlab@valeriandecarvalho.com`. The source trees have identical structure and contents except eight snake URL references in README.md, adapted to the local host. Commit hashes differ because of the author identities and, on source branches, the README URLs. Develop on `dev`, review before replacing `main`; back up and use an explicit lease for existing branches. `output` is generated, not a subdirectory of `main`.

## Design

Welcome to my world / Bienvenue dans mon univers. Website / Site web. GitHub, GitLab, LinkedIn. Keep 40 technology marks in two rows of 20, moving in opposite directions, and preserve the original verified local GIFs and static fallbacks. Maintain EN/FR parity and light/dark variants. Light palette: `#E8F1E5`, `#D2E6C6`, `#A9D28E`, `#6FA85F`, `#1E5A47`. Dark palette: `#1B2521`, `#2F4A3C`, `#4F7A60`, `#78B178`, `#B9D99A`.

## Automation and synchronization

**Development stage:** CI validates referenced local files on `dev` and `main`. The new workflows can publish only from `main`, on schedule or manual execution, once credentials are configured. Installing this package on `dev` does not activate production publication. Disable the previous GitHub workflow and old GitLab fallback schedule before enabling the new ones.

Target: both platforms generate GitHub and GitLab snakes (four SVGs), preserve each last valid platform snapshot on failure, and replicate validated output with the appropriate identity. Avoid overlapping publishers using explicit leases and freshness checks; never place tokens in the repository. Both platforms currently have manually generated output snapshots. The same-host cross-branch relative paths did not render on GitLab; use explicit raw URLs for the respective host instead. No generated SVGs are duplicated in source branches. Keep the temporary `github-snake.svg` compatibility copy until all old references are retired.

### Source adaptation and comparison

Run `node scripts/synchronize.mjs adapt` in each local clone on `dev` or `main`. The shared script reads the configured `origin` and replaces only the eight known snake image references, preserving the rest of the README. It performs no commit, push or remote write. Validate local assets, review changes, then amend the root commit with the corresponding local identity. After both commits, from the GitHub clone run `node scripts/synchronize.mjs verify ../../gitlab/valeriandecarvalho` to compare committed contents, accounting for the platform-specific image URLs, and verify identities and root commit policy. From GitLab use the analogous path to GitHub. Verify requires both working trees clean and on the same source branch. Actual platform rendering must still be checked in the browser.

### Generation

`node scripts/generate.mjs <new-output-directory> [both|github|gitlab]` generates light/dark SVGs using the pinned `generate-snake-animation@3.5.0` CLI. Requires Node.js, npm/npx and Bash (Git Bash on Windows). GitHub generation requires `GITHUB_TOKEN` in the environment; GitLab uses public contribution data. Example: `node scripts/generate.mjs ../../snake-auto-test both`. The destination must not exist. SVGs are staged and checked before the new directory is published locally. If either requested generation fails, no new snapshot is published and previous snapshots are untouched. Select one platform to generate only its pair. The check verifies basic SVG structure and size, not actual contribution accuracy or rendering. No Git operation or remote write is performed. Keep tokens out of files and logs.

### Output publication and fallback

`node scripts/publish.mjs --dry-run` reads both public output branches, generates stale pairs as needed, and reports what it would publish. It performs no remote writes. `--force` requests regeneration regardless of freshness. The live command `node scripts/publish.mjs` requires write credentials for each target whose tree needs updating. Never run the live command from unreviewed code. It writes only `refs/heads/output`, using an exact SHA-bound force-with-lease and a parentless commit with the appropriate author and committer identity. No credentials are placed in remote URLs or saved to Git config. It does not update `main` or `dev`.

Each generated pair contains a timestamp in an invisible SVG comment. A pair with a valid matching timestamp less than 20 hours old is reused. Older unmarked pairs are eligible for regeneration. The newest valid pair from either readable branch is retained if its generation fails; if no complete four-SVG snapshot can be assembled, no publication is attempted. The legacy `github-snake.svg` remains as long as either readable branch contains it. Remove it from both branches only after production references have migrated and publication jobs have been paused. No additional metadata files are introduced. A failed operation results in nonzero exit status even if another target was successfully updated. A later successful run can reconcile divergent snapshots. Per-host CI locks and exact leases prevent blind overwrites; the two providers do not share a distributed lock, and cross-provider publication is not atomic. Simultaneous or partial updates can temporarily diverge. The next successful run reconciles the latest valid pairs.

GitHub Actions runs on `main` daily at 04:19 UTC, or manually, using its automatic `GITHUB_TOKEN` with Contents write and a `GITLAB_WRITE_TOKEN` repository secret. GitLab CI/CD runs on `main` only for schedules and manual web pipelines, using masked CI/CD variables `GITHUB_WRITE_TOKEN` (fine-grained GitHub PAT limited to the profile repo with Contents read/write) and `GITLAB_WRITE_TOKEN` (GitLab Git-over-HTTPS write credential). The GitLab workflow exports the GitHub PAT as `GITHUB_TOKEN` to generate GitHub contributions. Create the GitLab schedule in the UI for `0 8 * * *`, timezone Europe/Paris. Do not configure the new schedule until `main` is ready. Protect secrets, restrict credentials to the profile repo when possible, and permit authorized force updates on `output`. Tokens with expiry need renewal; runners, API access and CI quotas are not guaranteed. GitHub and GitLab schedules can be delayed. No CI job is triggered by output pushes under the new rules.

Source branch replication is still manual; `synchronize.mjs` adapts and compares the two local clones. A policy for automatic source-branch replication, including conflict handling and avoiding unexpected overwrites of human edits, is a separate step. Real hosted CI, credentials, branch protection and cross-host failure behavior have not been tested yet.

## Configuration

For GitLab, configure the CI file path `.gitlab/workflows/ci.yml` in Settings > CI/CD > General pipelines. Run `node scripts/validate.mjs` from the repository root. CI only validates files on `dev`. Scheduled GitHub workflows run from the default branch; GitLab schedule creation is separate from the YAML file.

## Maintenance and troubleshooting

Keep backup mirrors before history rewrites. Do not overwrite `main` or `output` during the README rendering test. Test both profiles, languages, themes, and image links. A successful local validation checks files, not platform HTML rendering, animation authenticity, credentials or email deliverability. Verify the public contact mailbox before relying on it. If CI cannot run due to account restrictions, run validation locally and retain the existing production assets.
