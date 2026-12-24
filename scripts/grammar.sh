#!/usr/bin/env bash
# The grammar in tree-sitter-xlang/.
#
#   scripts/grammar.sh generate        writes src/parser.c and the other generated files
#   scripts/grammar.sh test            generated files up to date, grammar and highlighting tests, queries
#   scripts/grammar.sh parse <dir>...  parses every .xl file below the directories
#
# TREE_SITTER names another tree-sitter binary (0.27.3).
set -euo pipefail

tree_sitter=${TREE_SITTER:-tree-sitter}
root=$(cd "$(dirname "$0")/.." && pwd)
command=${1:-}
shift || true

# ABI 14 is what every released Zed loads.
generate() { (cd "$root/tree-sitter-xlang" && "$tree_sitter" generate --abi 14); }

case $command in
generate) generate ;;
test)
    before=$(mktemp -d)
    trap 'rm -rf "$before"' EXIT
    cp -R "$root/tree-sitter-xlang/src/." "$before"
    generate
    diff -rq "$before" "$root/tree-sitter-xlang/src" || {
        echo "generated files were out of date; commit the new ones" >&2
        exit 1
    }
    cd "$root/tree-sitter-xlang"
    "$tree_sitter" test
    # A query with an unknown node or field fails to load.
    for query in "$root"/languages/xlang/*.scm; do
        "$tree_sitter" query --quiet "$query" test/highlight/basics.xl
        echo "query ok: ${query##*/}"
    done
    ;;
parse)
    files=$(mktemp)
    trap 'rm -f "$files"' EXIT
    # test/unit/diag of xlc holds programs the compiler must refuse.
    for directory in "$@"; do
        find "$(cd "$directory" && pwd)" -name '*.xl' -type f -not -path '*/test/unit/diag/*'
    done >"$files"
    test -s "$files" || { echo "no .xl file below: $*" >&2; exit 1; }
    cd "$root/tree-sitter-xlang"
    "$tree_sitter" parse --quiet --stat --paths "$files"
    ;;
*)
    sed -n '2,8s/^# \{0,1\}//p' "$0" >&2
    exit 2
    ;;
esac
