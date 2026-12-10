# Releasing n8n-nodes-lcrs

This repository is a read-only mirror of `integrations/n8n` in the lcrs.fr repository: each
commit is a snapshot pushed by `integrations/n8n/mirror.sh`. Changes are made, reviewed and tested
there, never here. The tests read the shared fixtures and the OpenAPI document of lcrs.fr, so they
stay in that repository (no `test/` here) and this mirror only runs lint and build
(`.github/workflows/ci.yml`).

Releases are published to npm by GitHub Actions with npm provenance
(`.github/workflows/publish.yml`), as n8n requires for verified community nodes since 1 May 2026.
Never publish from a workstation, and never run `npm run release` locally: release-it would commit
to this mirror, whose commits must stay the snapshots pushed by `mirror.sh`.

## One-time setup

1. Public GitHub repository `lcrs-fr/n8n-nodes-lcrs`, default branch `main`.
2. npm package `n8n-nodes-lcrs`, owned by the lcrs.fr npm account, with a Trusted Publisher
   (Settings › Publish access › Trusted Publishers › GitHub Actions): owner `lcrs-fr`, repository
   `n8n-nodes-lcrs`, workflow `publish.yml`, no environment. No `NPM_TOKEN` secret is then needed.
   A trusted publisher is set on an existing package: if npm refuses it before the first version,
   publish `1.0.0` through the same workflow with a short-lived granular token with publish rights, stored
   as the `NPM_TOKEN` secret of the mirror, then add the trusted publisher and delete both the
   secret and the token. Done on 2026-12-09: the token had to bypass 2FA (otherwise `EOTP`), and
   npm staged the version (placeholder `0.0.0-stage`, then "validating") until a maintainer
   approved it on npmjs.com with 2FA. Releases now go through the trusted publisher only.
3. n8n Creator Portal account for lcrs.fr (for the verification request and the templates).

## Each release

In the lcrs.fr repository:

1. Bump the version (semantic versioning: patch for a fix, minor for a new operation, field or
   event, major for a breaking change such as a removed field or a renamed output) in
   `package.json`, `package-lock.json` and `PACKAGE_VERSION` (`nodes/Lcrs/constants.ts`, sent in the
   `Lcrs-Integration` header), and add a `## <version>` entry to `CHANGELOG.md`.
2. Run the connector tests: `sh integrations/run-tests.sh` (all green).
3. Commit, then check the mirror commit without pushing:
   `sh integrations/n8n/mirror.sh --dry-run --tag`.
4. Push the mirror and the version tag: `sh integrations/n8n/mirror.sh --tag`.
   The tag (`1.0.0`, without `v`) starts `publish.yml`, which runs lint and build and publishes the
   package with provenance.
   If it stops with "Miroir injoignable" although the key is loaded, GitHub has probably moved to
   new IP addresses and SSH refuses them without a terminal ("Host key verification failed"):
   run it again with `GIT_SSH_COMMAND="ssh -o CheckHostIP=no"`.
5. Check the published package:

   ```sh
   docker run --rm -e HOME=/tmp/h node:22 sh -c 'mkdir -p /tmp/h && cd /tmp/h && npx -y @n8n/scan-community-package n8n-nodes-lcrs'
   ```

   The scanner builds native modules: use the full `node:22` image (with `-slim`, or a Node
   without build tools, `npx` exits with code 1 and no message).

   The scanner must pass (no runtime dependency, no access to the environment or the file system,
   English only), and npm must show the provenance of the release.
6. First release only: submit the package for verification in the n8n Creator Portal (public
   GitHub repository, MIT license, provenance). Review can take up to four weeks.

## Templates

`templates/` holds the workflow templates (spreadsheet → short link, article → short link →
social post, destination down → team alert). Submit them one at a time from the Creator Portal,
once the node is published, importing each JSON file into an n8n instance first to check it.
