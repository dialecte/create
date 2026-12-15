### Changed

- **Breaking (scaffolded package): it takes `@dialecte/core` as a peer dependency** (and as a dev dependency, for its own build and tests), no longer as a plain dependency. The default range is now `^0.23.0` (it was `^0.10.0`). An app that uses the package installs `@dialecte/core` next to it, so one copy of core serves the whole app.
- **Breaking (scaffolded package): the scaffold needs `@dialecte/core` 0.23.0 or later.** `--core-version` still sets the range, but the generated types name `ExtendedQuery` and `ExtendedTransaction`, which core exports from 0.23.0: on 0.22.0 or earlier the scaffold's type check fails (`TS2694`).
- A package scaffolded before keeps working as it is. To take the same shape, move `@dialecte/core` from `dependencies` to `peerDependencies` and `devDependencies` at `^0.23.0`, run `npm install`, and add the two types to `hydrated.types.ts` (copy them from a new scaffold); its apps then install `@dialecte/core` themselves. Between 0.10 and 0.23 core itself has breaking changes: read its changelog before moving the range.

### Added

- The generated `hydrated.types.ts` names `ExtendedQuery<Custom>` and `ExtendedTransaction<Custom>` next to `ExtendedDocument<Custom>`, for a local extension verb that calls the verbs of other modules.
