### Added

- The derivation check (`npm run proof`'s dialecte tier) also compiles type probes against each dialecte's committed files, closed value sets included, and reports `<dialecte> probes: <n> failing`.

### Changed

- **Breaking (generated types):** an attribute's generated type is closed - exactly its values, a value outside fails to compile - when the schema closes the value set: an enumeration on a text type, a union of such, a fixed value (now checked before an enumeration), a tag declared several ways whose every declaration closes it. It stays open, its values as hints, otherwise: an enumeration on a non-text type, a list, a union with an open member, a declaration whose attribute wildcard admits it. A closed type is the schema's canonical spelling: a value a valid document writes differently (padding a token-like type trims, `1` for a fixed `true`) is read as written. Reading is unchanged: validation reports a value outside the set. Regenerate the dialecte; a value outside its set no longer compiles.
