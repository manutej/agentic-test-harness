# Language analyzers before every commit

The cheapest check is the one that runs before the code is committed, on every change, with no judgement involved.

1. Copy `assets/pre-commit-config.yaml` from the skill folder to `.pre-commit-config.yaml` in your repository. Run `pre-commit autoupdate` to pin current versions, then `pre-commit install`.
2. Python: ruff (lint and format) and mypy or pyright (types). Java: the compiler with `-Xlint:all -Werror`, Error Prone and SpotBugs, run through the build.
3. The hook also runs `harness check` and `harness lock --check`, so a contract edit or a relaxed setting cannot be committed unseen.
4. Give the analyzers a claim, so the gate holds them too:

```json
{ "id": "C3", "statement": "The code passes the type checker and the linter with no finding.", "obligations": [
  { "id": "C3.a", "scope": "static", "depth": "example", "oracle": "implicit", "uses": "core/static-analyzers-pre-commit" } ] }
```

```bash
harness run --target C3.a --expect "Success" -- mypy src/
```

A hook can be skipped with `--no-verify`. That is why the same check is also an obligation: the gate has no skip flag.
