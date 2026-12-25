# Contributing

This repository is the Zed extension for **xlang** (`.xl`). It stands as the
`xl-zed/` git submodule of [hasirciogluhq/xlang](https://github.com/hasirciogluhq/xlang)
and references nothing of that repository's tree.

## Setup

- [Zed](https://zed.dev) and the Rust toolchain from rustup (the extension API is `zed_extension_api`).
- The [Tree-sitter CLI](https://github.com/tree-sitter/tree-sitter/tree/master/crates/cli) 0.27.3 and a
  C compiler, for the grammar.
- A manual check: install the extension as a dev extension from Zed
  (*Extensions → Install Dev Extension*) pointed at this directory.

## Checks

```sh
cargo fmt --check
cargo test
cargo clippy --target wasm32-wasip2 -- -D warnings
scripts/grammar.sh test            # generated files up to date, grammar and highlighting tests, queries
scripts/grammar.sh parse <dir>...  # every .xl file of these directories must parse
```

## Changing the grammar

Zed compiles the grammar from the commit that `rev` in `extension.toml` names, not from the working
tree. A change therefore takes two commits:

1. Edit `tree-sitter-xlang/`, run `scripts/grammar.sh generate`, add a test to
   `tree-sitter-xlang/test/corpus/`, run `scripts/grammar.sh test` and commit.
2. Set `rev` to the full hash of that commit and commit `extension.toml` with the queries that use the
   change.

Merge such a pull request with a **merge commit**: a squash or a rebase gives the commit another hash,
and `rev` then names a commit that `main` does not have. CI checks that `rev` has the grammar of the
tree.

## Publishing

Zed's registry is the repository [zed-industries/extensions](https://github.com/zed-industries/extensions). Its
[AI policy](https://github.com/zed-industries/extensions/blob/main/AI_POLICY.md) wants a person to open the pull request, to write its
text and to answer the reviewers, and the
[prerequisites](https://zed.dev/docs/extensions/publishing/prerequisites) want the extension tried in Zed at the submitted commit.

1. Install this directory as a dev extension at the release tag and try it: highlighting, an error on save, formatting, a run button.
2. Fork `zed-industries/extensions` to a personal account and, in a clone of the fork:

   ```sh
   git checkout -b add-xlang
   git submodule add https://github.com/hasirciogluhq/xl-zed.git extensions/xlang
   git -C extensions/xlang checkout main     # a commit on a branch, with the version below in extension.toml
   ```

3. Add to `extensions.toml`, then run `pnpm install && pnpm sort-extensions`:

   ```toml
   [xlang]
   submodule = "extensions/xlang"
   version = "0.1.0"
   ```

4. Commit, push and open the pull request.

Every later version is another pull request there that moves the submodule and the `version`.

## Rules

- Commits are [Conventional Commits](https://www.conventionalcommits.org/); release-please
  sets the versions and `CHANGELOG.md` from them.
- Repo content is English (code, comments, docs, commits).
- The grammar (`tree-sitter-xlang/`), the queries and the language config (`languages/xlang/`) stay in
  step with the language: a new keyword or form updates them here.
- Language documentation lives in [xlang-docs](https://github.com/hasirciogluhq/xlang-docs);
  this extension is documented only in this repository's `README.md`.
- **Never add `Co-Authored-By` trailers, "Authored by Claude" or any "Generated with Claude Code"**
  line to commits, PRs or files in this repository.
- A change here is pushed first; the main repo then commits the updated
  submodule pointer.

## License

By contributing you agree that your contribution is licensed under the
Apache License, Version 2.0 ([LICENSE](LICENSE)).
