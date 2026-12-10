# Contributing to Easelkeep

Thank you for helping artists keep track of their work. Bug reports, ideas, code and corrections to the consignment-law table are all welcome.

## Getting set up

Follow **Build from source** in the [README](README.md#build-from-source). In short: Node.js 20+, Rust stable and the Tauri prerequisites, then `npm ci`.

| Command                                               | What it does                                           |
| ----------------------------------------------------- | ------------------------------------------------------ |
| `npm run app:dev`                                     | Desktop app with hot reload                            |
| `npm run dev:demo`                                    | Browser demo with sample data (no Rust needed)         |
| `npm test`                                            | Domain and PDF tests (Vitest, in-memory SQLite)        |
| `npm run test:e2e`                                    | End-to-end tests against the browser demo (Playwright) |
| `npm run lint`, `npm run typecheck`, `npm run format` | Front-end checks                                       |
| `cargo test --workspace`                              | Rust tests (storage, photo import, sync)               |
| `npm run screenshots`                                 | Regenerate the README images from the demo             |

## Where things live

- `crates/easelkeep-core/` — Rust that touches the disk: SQLite bridge, library folder, photo import, folder sync, backups. No GUI dependencies; tests run anywhere.
- `src-tauri/` — the desktop shell and its commands. Every path it accepts is confined to the library folder.
- `src/db/`, `src/domain/` — schema migrations and all business logic. Add a **new** migration to `src/db/schema.ts` for schema changes; never edit one that has shipped.
- `src/pdf/` — agreement, receipt, certificate and provenance templates.
- `src/law/states.ts` — the consignment statute table. Please link an official source for any change.
- `src/ui/` — the React interface. `src/platform/` hides the difference between the desktop app and the browser demo.

## Pull requests

1. Keep changes focused, and add or update tests with them.
2. Run the checks in the pull request template.
3. Add a line under **Unreleased** in [CHANGELOG.md](CHANGELOG.md) for anything an artist would notice.

CI runs linting, type checks, unit tests, end-to-end tests, `cargo fmt`, `clippy` and the Rust tests on Linux, plus the core tests on macOS and Windows.

## Releasing

Versions follow [Semantic Versioning](https://semver.org); tags are `vX.Y.Z`. Build numbers come from CI (`EASELKEEP_BUILD_NUMBER` is the workflow run number) and are shown in **Settings → About** and on the release.

1. Bump every manifest at once and open the changelog section:

   ```bash
   npm run version:bump minor
   ```

2. Fill in the new section of `CHANGELOG.md`, then check everything agrees:

   ```bash
   npm run version:check
   ```

3. Commit, tag and push:

   ```bash
   git commit -am "Release 1.1.0" && git tag -a v1.1.0 -m "Easelkeep 1.1.0" && git push --follow-tags
   ```

The **Release** workflow verifies the tag against the manifests and changelog, drafts the release with the changelog as notes, builds macOS (Apple silicon and Intel), Windows and Linux installers, attaches `SHA256SUMS.txt`, and publishes. To rebuild an existing tag, run the workflow manually and enter the tag.

## Code of conduct

Be kind and constructive. Easelkeep is for artists of every background and level of technical experience; write issues, docs and interface text with them in mind.
