### Changed

- **Breaking (scaffolded package): it takes `@dialecte/core` as a peer dependency** (and as a dev dependency, for its own build and tests), no longer as a plain dependency. The default range is now `^0.23.0` (it was `^0.10.0`): `--core-version` still sets another. An app that uses the package installs `@dialecte/core` next to it, so one copy of core serves the whole app.

### Added

- The generated `hydrated.types.ts` names `ExtendedQuery<Custom>` and `ExtendedTransaction<Custom>` next to `ExtendedDocument<Custom>`, for a local extension verb that calls the verbs of other modules.
