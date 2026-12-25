# xl-zed — notes for Claude

## What this repo is
- The Zed extension for **xlang** (`.xl`). It stands as the `xl-zed/` git submodule of `hasirciogluhq/xlang` and references nothing of that repo's tree.
- Highlighting and the other queries work on the Tree-sitter grammar in `tree-sitter-xlang/`; diagnostics and formatting come from the language server [xl-lsp](https://github.com/hasirciogluhq/xl-lsp).

## The grammar
- Zed takes only Tree-sitter grammars, cloned from a git repository at a commit. It is this repository: `[grammars.xlang]` in `extension.toml` has `path = "tree-sitter-xlang"` and `rev` = a full commit hash.
- A grammar change is two commits: the grammar with its generated files, then `rev` set to that commit (CONTRIBUTING.md). Merge with a merge commit, never squash or rebase: `rev` must stay reachable from `main`.
- The compiler is the authority: `grep -rn "@grammar" src/` in `xlc` lists every form. What the compiler decides by lookahead (a newline that ends a statement, `{` after a condition, `<` of type arguments, `?`) is decided in `src/scanner.c` the same way.
- `src/parser.c`, `src/grammar.json`, `src/node-types.json` and `src/tree_sitter/` are generated (`scripts/grammar.sh generate`); never edit them.
- In Zed a later highlight pattern wins over an earlier one.
- The directory must not be named `grammars/`: Zed writes its clone there.

## The language server
- `src/lib.rs` only finds, downloads and starts `xl-lsp`. Zed builds an extension from Rust only (README.md, "Why there is Rust here"), so keep it that small. The id `xl-lsp` in `extension.toml` is the key users write under `lsp` in their settings.
- The names of the release archives come from `scripts/dist.sh` of xl-lsp.
- A new editor feature belongs in xl-lsp, not here.

## Layout
- The README table lists the files; keep it and the settings it shows in step with the tree in the same change.
- Docs of the language live in `xlang-docs/`; this extension is documented only in this repo's `README.md`.

## Tooling
- Checks: CONTRIBUTING.md; CI runs the same and packages the extension with Zed's own tool. A dev extension is installed from Zed's *Extensions → Install Dev Extension*; Zed compiles it itself.
- `target/`, `Cargo.lock`, `extension.wasm` and `grammars/` (what Zed builds) are not committed.

## Rules
- Repo content is English (code, comments, docs, commits). User chat is Turkish.
- Keep the grammar, the queries and the language config in step with the language: a new keyword or form updates them here.
- File edits use the built-in Read/Edit/Write tools.
- **Never add `Co-Authored-By` trailers, "Authored by Claude" or any "Generated with Claude Code"** line to commits, PRs or files in this repo.
- Commits here are pushed first; the main repo then commits the updated submodule pointer.
