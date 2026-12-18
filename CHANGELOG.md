# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [0.5.0] - 2026-12-18

### Changed

- **Breaking**: the generated package declares `@dialecte/core` as a peer dependency at `^0.24.0` by default (it was `^0.23.0`). Migration: pass `--core-version` to scaffold another range; a package scaffolded earlier changes its own `package.json`. The templates are unchanged.

## [0.4.0] - 2026-12-15

### Added

- The generated `hydrated.types.ts` names `ExtendedQuery<Custom>` and `ExtendedTransaction<Custom>` next to `ExtendedDocument<Custom>`, for a local extension verb that calls the verbs of other modules.

### Changed

- **Breaking (scaffolded package): it takes `@dialecte/core` as a peer dependency** (and as a dev dependency, for its own build and tests), no longer as a plain dependency. The default range is now `^0.23.0` (it was `^0.10.0`). An app that uses the package installs `@dialecte/core` next to it, so one copy of core serves the whole app.
- **Breaking (scaffolded package): the scaffold needs `@dialecte/core` 0.23.0 or later.** `--core-version` still sets the range, but the generated types name `ExtendedQuery` and `ExtendedTransaction`, which core exports from 0.23.0: on 0.22.0 or earlier the scaffold's type check fails (`TS2694`).
- A package scaffolded before keeps working as it is. To take the same shape, move `@dialecte/core` from `dependencies` to `peerDependencies` and `devDependencies` at `^0.23.0`, run `npm install`, and add the two types to `hydrated.types.ts` (copy them from a new scaffold); its apps then install `@dialecte/core` themselves. Between 0.10 and 0.23 core itself has breaking changes: read its changelog before moving the range.

## [0.3.0] - 2026-12-08

### Added

- **A scaffolded package holds an `AGENTS.md`** (the rules a coding agent follows, with the session check) and
  ignores `AGENTS.local.md`.
- The derivation check (`npm run proof`'s dialecte tier) also compiles type probes against each dialecte's committed files, closed value sets included, and reports `<dialecte> probes: <n> failing`.

### Changed

- **Breaking (scaffolded package):** the default engine range is `^0.10.0` (was `^0.8.0`); `--core-version` still sets another.
- **Breaking (scaffolded package):** its type bench measures each change against the base it goes onto and stores nothing: its first `npm install` no longer writes a type-bench baseline, `type-bench` / `type-bench:check` run `dialecte bench` directly, and its CI type-perf job hands the change's base to the bench. A change more than 5% over its base explains the cost with a `- Type cost: <why>` line in its changelog. A package scaffolded before keeps working once it pins cli 0.10.0 and deletes its `benchmarks/types/<version>/baseline.json`.
- **Breaking (generated types):** an attribute's generated type is closed - exactly its values, a value outside fails to compile - when the schema closes the value set: an enumeration on a text type, a union of such, a fixed value (now checked before an enumeration), a tag declared several ways whose every declaration closes it. It stays open, its values as hints, otherwise: an enumeration on a non-text type, a list, a union with an open member, a declaration whose attribute wildcard admits it. A closed type is the schema's canonical spelling: a value a valid document writes differently (padding a token-like type trims, `1` for a fixed `true`) is read as written. Reading is unchanged: validation reports a value outside the set. Regenerate the dialecte; a value outside its set no longer compiles.
- **A scaffolded package runs on `@dialecte/cli` 0.13.0** (pinned exactly, was 0.3.1).
- The repository's own tooling runs on `@dialecte/cli` 0.13.0 (nothing changes for a user of the generator).
- **A scaffolded package's `lint:check` runs `oxlint --deny-warnings`:** a lint warning fails its check and its CI lint job. The repository's own `lint:check` does the same.

## [0.2.1] - 2026-11-04

### Changed

- **A scaffolded package passes its own gate from its first `npm install`**: `dialecte gate --full` and `dialecte contrib` are green on a fresh package, its skill check included.
  - create formats the package with its own formatter configuration once the names are substituted; `npm run format:fix` is no longer a step after the install.
  - Its `prepare` script (`husky && node scripts/prepare.mjs`) writes the skill's API index (`dialecte skills generate`) on every install, and the type-bench baseline once, when there is none; from then on the baseline changes only when the package runs `npm run type-bench`. A step that cannot run prints one line saying how to run it by hand (`skills index not generated: run \`npm run skills:generate\``) and the install goes on; `npm run skills:check` still reports a missing or stale index.
  - Its entry and test helpers carry a JSDoc summary and an `@intent` tag, so its skill's API index lists them: `create<Name>Project`, `create<Name>TestProject`, `create<Name>TestRecord`, `assertValid<Name>Xml`, `assertExpectedElementQueries`, `assertUnexpectedElementQueries`.
- create's next steps make the repository before the install (`git init`, `npm install`, then a first commit), so husky points git at the package's hooks and every commit runs them; the first commit holds what the install wrote.
- A scaffolded package's readme and docs home page are titled with its name again (0.2.0 wrote `**packageName**`).
- `generate` formats its output with create's own oxfmt when npm installed it beside create (`npm create`, npx) and the project configures oxfmt without installing it; before, the output was left unformatted without a word.
- **A scaffolded package runs on `@dialecte/cli` 0.3.1** (pinned exactly, was 0.0.3) and declares the contributor profile: its full gate checks, checks the skills, builds, then runs the node and the browser-only tests with the runner's defaults; the docs build and the type bench run in `dialecte contrib`. Its commit hook runs `npm run check` (no longer `format:fix`), then the tests through `dialecte gate --hook` (the suite, unless a green `gate --full` of the committed tree answers it), then the build.
- The repository's own tooling runs on `@dialecte/cli` 0.3.1 (nothing changes for a user of the generator).

## [0.2.0] - 2026-11-04

### Added

- A generated dialecte ships its own agent skill, `skills/dialecte-<id>/SKILL.md`, with the verb map and hook list generated from its source (`npm run skills:generate`) and an API index of its verbs by intent (`references/api.md`); `npm run skills:check` verifies them. The hello-world example carries `@intent` tags.
- Agent skill `dialecte-create` ships with the package, in `skills/`: scaffolding and regenerating a dialecte, the generator's gates, the type-performance commands.

### Changed

- **Breaking (scaffolded package):** the test helpers of a scaffolded package are written for the one-object XML check of `@dialecte/core` 0.8: `create<Name>TestProject` checks its fixtures with `assertValid<Name>Xml({ xml, label, requireComplete: false })`.
- **Breaking (scaffolded package):** the default engine range is `^0.8.0` (was `^0.6.0`, against which a scaffold failed its type-check and node tests: the template is written for the core 0.8 test helpers); `--core-version` still sets another.
- A scaffolded package runs its tests in two tiers. `npm run test:node` runs every test in node, on the in-memory store (the `node` vitest project, whose setup file calls `useTestStorage({ type: 'inMemory' })`); `npm run test:browser` runs the browser-only tests in Chromium (none in a new package, listed in `BROWSER_ONLY_TEST_FILES` of `vitest.config.constants.ts`); `npm test` runs both; `npm run test:browser:all` runs the whole suite in Chromium, as its CI does after the node tier. The vitest config refuses a listed test file that does not exist. Its `dialecte` field also declares the gate steps (fast and full) and its test helpers as production code: `dialecte gate` and `dialecte tdd` read them from `@dialecte/cli` 0.2, the first release that has those commands.
- The xmlns constants of a scaffolded package's test entry (`XMLNS_<NAME>_NAMESPACE`, `ALL_XMLNS_NAMESPACES`) live in `test/xmlns.constants.ts`, still exported from the test entry, and its extension modules are typed once, as `<Name>Test.Modules`.
- The readme and docs of a scaffolded package give the command of each test tier, and tell a consumer of its test helpers to run them in node with a setup file of its own calling `useTestStorage({ type: 'inMemory' })` (depending on `@dialecte/core` itself); a project the helpers open inside a running test is destroyed when that test ends.
- The install check (`npm run test:cli:install`) also runs the scaffold's node tests, and fails when one fails or none runs.
- A scaffolded package's `npm run check` type-checks its Vite and Vitest configs too (`type-check:node`): an error in them no longer goes unseen.
- The repository's own tooling runs on `@dialecte/cli` 0.3.0 (nothing changes for a user of the generator): the contributor profile, the tests with the runner's defaults, and a commit hook that checks, runs the TypeScript tests through `dialecte gate --hook` (the suite, unless a green `gate --full` of the committed tree answers it), then builds.

### Fixed

- A scaffolded package's Vite config no longer reads `import.meta.env`, which a config file never has (it runs in Node): its build had no source maps, whatever the mode. It now emits them when `NODE_ENV` is `development` (`NODE_ENV=development npm run build`); a plain build stays without, as before.

## [0.1.0] - 2026-10-14

### Added

- Each declaration names its declared type in `type` (its Clark name) when the type is named: an instance may name that type with `xsi:type` too, besides its `variants`.

### Changed

- **Breaking (generated types):** an element that may take another type with `xsi:type` gets a union of attribute types on `'xsi:type'` instead of one type with an open hint. Its own member has its attributes, with `'xsi:type'` naming its own type or absent (no own member for an abstract type: an instance names one of the others); each type it may take has its member, `'xsi:type'` required. Each member is a type of its own, named after the union: `AttributesGetDirectory_tSCSM`, `AttributesGetDirectory_Own` for the element's own (a number added if another type of the file has the name). Each literal is the value core stores: the local name in the default namespace, `prefix:local` in another. Reading an attribute only some types have now needs a check of `'xsi:type'` first. Every member is written out with every attribute of the union, those it lacks as optional `undefined`: the attribute names of the element reach every member, and an attribute of another type is refused once a type is named - and TypeScript checks them as written, no helper type to compute. Elements without such types are generated as before.
- **Breaking (CLI):** `create --namespace` is removed. The default namespace is the root element's, which the generated `xsi:type` values and the scaffold's namespaces check rely on; any other made a package that failed its own test.
- A flag a command does not take is refused by name instead of ignored.
- `OptionalAttributeNames` lists the attributes of every member of a union, not only those all members share.
- A scaffolded package declares in its `namespaces` config every namespace the definition gives a prefix, and a test checks the config still agrees with the definition (default namespace, prefixes): core stores `xsi:type` values with the config's prefixes, the types with the definition's.
- `--root` takes any global element of the schema, also one another element holds: a schema whose every element is held by another (FHIR) can now be generated. The automatic choice is unchanged.
- **Breaking:** The generator is rebuilt: it reads any XSD 1.0 schema and writes the definition `@dialecte/core` 0.6 reads, so regenerate your dialecte.
- **Breaking:** A tag declared several ways keeps each declaration, attributes and text carry their facets in their datatype, and identity constraints sit on the declaration that declares them.
- The generated `TYPES` lists the types an element may take with `xsi:type`, and the generated attribute types offer `xsi:type` where an element may name one.
- For a tag declared several ways, the by-tag attribute type hints the values any of its declarations accepts.
- A scaffolded package targets `@dialecte/core` `^0.6.0` and wires `TYPES` into its config and its XML assertions.

### Fixed

- A scaffolded package whose schema writes its default namespace with a prefix (PLC's `ppx`) no longer declares that namespace a second time under the prefix, and its namespaces test leaves the default namespace out.
- Two types sharing a local name in two namespaces no longer get the same `xsi:type` value in the types (`'tA'` twice): the one outside the default namespace is `'prefix:tA'`.
- An element reached only through a type an element of `xs:anyType` may take no longer lists that element as its parent: such an element admits any content, so the parent and child tables now agree (it held no child either).
- A substitution group member whose type derives by a method its head, or a type on the way, blocks no longer stands for the head; if that leaves several possible roots, choose one with `--root`.
- The members of a member that blocks substitution stand for the head again.
- An element of `anyType` no longer offers `xs:anySimpleType` and `xs:anyAtomicType` as `xsi:type` types in a schema that imports the XML namespace.

## [0.0.7] - 2026-09-29

### Fixed

- `npm create @dialecte`, `npx @dialecte/create` and a scaffolded package's `npm run generate` do something: run through npm's bin link, the CLI used to exit without a word.

## [0.0.6] - 2026-09-29

### Added

- A scaffolded package checks every test fixture against its schema before the suite runs: a mistyped tag, a wrong namespace or an unknown attribute fails with a clear message.

### Fixed

- The default namespace of a scaffolded package is its root element's: an extension schema (IEC 61850-6-100 over SCL) used to give the extension's namespace to every document.

## [0.0.5] - 2026-09-29

### Changed

- A scaffolded package uses `@dialecte/cli` 0.0.3: its type bench measures the package's own types, library declarations skipped.

## [0.0.4] - 2026-09-28

### Added

- A scaffolded package ships a worked example written with its schema's own elements: a query (`sayHello`) and a transaction (`ensure<Child>`), each with a table-driven test.
- The definition describes types and structure: `type` on attributes and text, `contentModel`, `nillable`, `anyNamespace`, text `default` / `fixed`.
- An element declared differently under different parents keeps each declaration on that parent's edge (`children.details[child]`), read by `resolveDefinition` in `@dialecte/core`.
- `ATTRIBUTES.byParent`: the attributes of a child as declared under each parent, so `addChild` rejects an attribute its parent does not allow.
- `--root <element>` on `create` and `generate`, for a schema where several elements can start a document.
- `-v` / `--version`.

### Changed

- A scaffolded package targets `@dialecte/core` `^0.5.0`; regenerate an existing definition to use it.
- `ATTRIBUTES` is `{ byTag, byParent }`: read `ATTRIBUTES.byTag[tag]` where you read `ATTRIBUTES[tag]`.
- Generated files come out formatted with the project's own formatter.
- The default namespace is the schema's `targetNamespace`, or none when the schema declares none.
- A scaffolded package runs its tests out of the box (Playwright pinned, browser installed before `npm test`).
- The project factory of a scaffolded package accepts `dev`, e.g. `{ perf: true }`.

### Removed

- `children.choices`: choice groups are the `choice` nodes of `contentModel`.

### Fixed

- Identity fields match the schema's keys: no longer borrowed by the elements on a key's path, and wildcard keys now count.
- Substitution groups are resolved: members appear under their head's parents, abstract heads are gone.
- The root is never guessed: several candidates are refused until `--root` picks one.
- An element declared several times is no longer reduced to its first declaration.
- Element names that are not TypeScript identifiers (`boolean-value`) and values holding a quote produce files that compile.
- Extension methods are typed on a document opened from a project.
- The `type-check` script of a scaffolded package actually checks the code.
- `npm install` no longer fails in a freshly scaffolded package.
- A failed scaffold removes what it wrote.
- The default namespace is no longer read from a commented-out schema tag.
- Generating twice in one process works; a flag value starting with a dash is read as a value.

## [0.0.3] - 2026-07-06

### Changed

- Attribute keying is now predictable: an attribute in the element's own (default) namespace is keyed by its bare local name; any non-default-namespace attribute is always keyed `prefix:local` (e.g. `xsi:type`). This replaces qualify-on-collision, which only added a prefix when two attributes on an element shared a local name. Regenerating a dialect yields collision-safe, stable attribute keys — a prefixed non-default name can never clash with a bare default one — but a consumer that read a non-default attribute by its bare local name must switch to the prefixed name.

### Added

- Per-parent-context element namespaces: the generated definition now carries a namespace on a parent→child edge (`ChildDefinition.namespace`) when the child's declaring-schema namespace differs from the element's canonical one, so a local element name declared in more than one namespace serializes correctly under each parent. Emitted sparsely — only genuine overrides — and consumed by `@dialecte/core`'s `standardizeRecord` (falling back to the element's own namespace).

## [0.0.2] - 2026-06-26

### Added

- Generated dialects now ship `@dialecte/cli` (devDep + coverage / bench / narrowing / audit scripts), the `_type-perf.yml` gate workflow, and `.gitignore` entries for the throwaway probes.
- Repo dev tooling: `husky` pre-commit running `oxlint` + `oxfmt` (`npm run check`), plus this CHANGELOG.

### Changed

- Scaffolded `vite.config.ts` externalizes `@dialecte/core` + `dexie` (no longer bundled).

## [0.0.1] - 2026-06-16

### Added

- Initial release: `@dialecte/create` scaffolds and generates Dialecte SDKs from an
  XSD schema, running the Python generator in WebAssembly (no local Python required).
