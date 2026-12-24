// The external scanner: the decisions the compiler's parser makes by looking ahead
// (https://github.com/hasirciogluhq/xlc, src/lang/parser). It keeps no state.

#include "tree_sitter/parser.h"

#include <string.h>

// The order of `externals` in grammar.js.
enum TokenType {
  NEWLINE,
  BODY_OPEN,
  STRUCT_OPEN,
  EXPR_LT,
  CAST_LT,
  TRY,
  CLAUSE,
  ASM_DIRECTION,
  MOVE,
  QUANTIFIER,
  DIRECTIVE_END,
  ERROR_SENTINEL,
};

// Longer than every word the scanner compares with.
#define WORD_SIZE 16

static inline bool is_blank(int32_t c) { return c == ' ' || c == '\t' || c == '\r'; }

static inline bool is_digit(int32_t c) { return c >= '0' && c <= '9'; }

static inline bool is_word_start(int32_t c) {
  return (c >= 'a' && c <= 'z') || (c >= 'A' && c <= 'Z') || c == '_';
}

static inline bool is_word(int32_t c) { return is_word_start(c) || is_digit(c); }

static inline void advance(TSLexer *lexer) { lexer->advance(lexer, false); }

static inline bool emit(TSLexer *lexer, enum TokenType type) {
  lexer->result_symbol = type;
  return true;
}

/// Reads a word; a word that does not fit is cut, so it equals none of the known ones.
static void read_word(TSLexer *lexer, char word[WORD_SIZE]) {
  unsigned n = 0;
  while (is_word(lexer->lookahead)) {
    if (n < WORD_SIZE - 1) word[n++] = (char)lexer->lookahead;
    advance(lexer);
  }
  word[n] = 0;
}

static bool is_one_of(const char *word, const char *const *list) {
  for (; *list; list++) {
    if (strcmp(word, *list) == 0) return true;
  }
  return false;
}

/// Skips blanks, line breaks and line comments. Returns whether a line break was among them. A `/`
/// that starts no comment is consumed and reported in `slash`.
static bool skip_trivia(TSLexer *lexer, bool *slash) {
  bool newline = false;
  *slash = false;
  for (;;) {
    if (lexer->lookahead == '\n') {
      newline = true;
      advance(lexer);
    } else if (is_blank(lexer->lookahead)) {
      advance(lexer);
    } else if (lexer->lookahead == '/') {
      advance(lexer);
      if (lexer->lookahead != '/') {
        *slash = true;
        return newline;
      }
      while (!lexer->eof(lexer) && lexer->lookahead != '\n') advance(lexer);
    } else {
      return newline;
    }
  }
}

/// After the opening quote of a string or byte literal: moves past the closing one.
static void skip_quoted(TSLexer *lexer, int32_t quote) {
  while (!lexer->eof(lexer) && lexer->lookahead != '\n') {
    int32_t c = lexer->lookahead;
    advance(lexer);
    if (c == quote) return;
    if (c == '\\' && lexer->lookahead != '\n') advance(lexer);
  }
}

// The keywords that no type holds (`fn` is the one a type may hold).
static const char *const NOT_IN_TYPE[] = {
    "local",   "return",  "if",       "else",   "while",  "continue",  "break",  "do",
    "switch",  "case",    "default",  "defer",  "try",    "catch",     "unsafe", "import",
    "from",    "as",      "export",   "declare", "register", "global", "const",  "delete",
    "struct",  "class",   "interface", "impl",  "enum",   "type",      "define", "new",
    "virtual", "override", "self",    "for",    "except", "true",      "false",  NULL};

/// After a `<`: whether type arguments close with a `>`, everything in between being made of the
/// tokens of types (the compiler's `typeArgsClose`). Stops after that `>`.
static bool type_arguments_close(TSLexer *lexer) {
  int angles = 1;
  int groups = 0;
  bool slash;
  if (lexer->lookahead == '<') return false; // `<<`
  while (angles > 0) {
    skip_trivia(lexer, &slash);
    if (slash || lexer->eof(lexer)) return false;
    int32_t c = lexer->lookahead;
    if (is_word_start(c)) {
      char word[WORD_SIZE];
      read_word(lexer, word);
      if (is_one_of(word, NOT_IN_TYPE)) return false;
      if (lexer->lookahead == '\'' || lexer->lookahead == '"') return false;
      continue;
    }
    advance(lexer);
    switch (c) {
      case '<':
        if (lexer->lookahead == '<' || lexer->lookahead == '=') return false;
        angles++;
        break;
      case '>':
        if (lexer->lookahead == '=') return false;
        angles--;
        break;
      case '(':
      case '[':
        groups++;
        break;
      case ')':
      case ']':
        if (--groups < 0) return false;
        break;
      case '-':
        if (lexer->lookahead != '>') return false;
        advance(lexer);
        break;
      case '*':
        if (lexer->lookahead == '=') return false;
        break;
      case ',':
      case '.':
      case ';':
        break;
      default:
        if (!is_digit(c)) return false;
        while (is_word(lexer->lookahead)) advance(lexer);
    }
  }
  return groups == 0;
}

/// After the `>` of type arguments in an expression: whether what follows cannot be the right side
/// of a comparison (the compiler's `genericArgsAhead`).
static bool follows_expression_arguments(TSLexer *lexer) {
  bool slash;
  if (skip_trivia(lexer, &slash)) return true;
  if (slash) return false;
  if (lexer->eof(lexer)) return true;
  switch (lexer->lookahead) {
    case '(':
    case '{':
    case ')':
    case ']':
    case ',':
    case ';':
      return true;
    default:
      return false;
  }
}

/// The same after the type of a cast: false when an operand starts (`castTypeArgsAhead`).
static bool follows_cast_arguments(TSLexer *lexer) {
  static const char *const NOT_OPERANDS[] = {"as", "requires", "ensures", "invariant", "decreases",
                                             NULL};
  bool slash;
  if (skip_trivia(lexer, &slash)) return true;
  if (slash) return true;
  int32_t c = lexer->lookahead;
  if (is_word_start(c)) {
    char word[WORD_SIZE];
    read_word(lexer, word);
    return is_one_of(word, NOT_OPERANDS);
  }
  if (c == '!') {
    advance(lexer);
    return lexer->lookahead == '=';
  }
  return !(is_digit(c) || c == '"' || c == '(' || c == '[' || c == '~' || c == '|');
}

/// Whether a `:` that belongs to the `?` just read follows in this expression (`ternaryColonAhead`).
/// `line_ends` tells that a line break ends the expression.
static bool ternary_colon_ahead(TSLexer *lexer, bool line_ends) {
  int depth = 0;
  int pending = 0;
  while (!lexer->eof(lexer)) {
    int32_t c = lexer->lookahead;
    if (c == '\n' && depth == 0 && line_ends) return false;
    advance(lexer);
    switch (c) {
      case '/':
        if (lexer->lookahead == '/') {
          while (!lexer->eof(lexer) && lexer->lookahead != '\n') advance(lexer);
        }
        break;
      case '"':
        skip_quoted(lexer, '"');
        break;
      case '\'': // only `b'x'` holds one
        skip_quoted(lexer, '\'');
        break;
      case '(':
      case '[':
        depth++;
        break;
      case '{':
        if (depth == 0 && !line_ends) return false;
        depth++;
        break;
      case ')':
      case ']':
      case '}':
        if (depth-- == 0) return false;
        break;
      case ',':
      case ';':
        if (depth == 0) return false;
        break;
      case '?':
        if (depth == 0) pending++;
        break;
      case ':':
        if (depth == 0 && pending-- == 0) return true;
        break;
      default:
        break;
    }
  }
  return false;
}

/// After a `?` that touches its operand: whether it propagates (`tryOperatorAhead`).
static bool propagates(TSLexer *lexer, bool line_ends) {
  while (is_blank(lexer->lookahead)) advance(lexer);
  if (lexer->eof(lexer)) return true;
  int32_t c = lexer->lookahead;
  switch (c) {
    case '\n':
    case ';':
    case ')':
    case ']':
    case '}':
    case '{':
    case ',':
    case ':':
    case '.':
    case '?':
    case '+':
    case '/':
    case '%':
    case '|':
    case '^':
    case '<':
    case '>':
    case '=':
      return true;
    case '!':
      advance(lexer);
      if (lexer->lookahead == '=') return true;
      break;
    case '&':
      advance(lexer);
      if (lexer->lookahead == '&') return true;
      break;
    case 'a': {
      char word[WORD_SIZE];
      read_word(lexer, word);
      if (strcmp(word, "as") == 0) return true;
      break;
    }
    default:
      break;
  }
  return !ternary_colon_ahead(lexer, line_ends);
}

/// After a `{`: whether a struct literal body follows, `}` or `name:` (`looksLikeStructLiteral`).
static bool struct_literal_ahead(TSLexer *lexer) {
  bool slash;
  char word[WORD_SIZE];
  skip_trivia(lexer, &slash);
  if (slash) return false;
  if (lexer->lookahead == '}') return true;
  if (!is_word_start(lexer->lookahead)) return false;
  read_word(lexer, word);
  skip_trivia(lexer, &slash);
  if (slash || lexer->lookahead != ':') return false;
  advance(lexer);
  return lexer->lookahead != '=';
}

/// At the first letter of a word: whether a contract or loop clause starts. `invariant:` is a field.
static bool clause_ahead(TSLexer *lexer) {
  static const char *const CLAUSES[] = {"requires", "ensures", "invariant", "decreases", NULL};
  char word[WORD_SIZE];
  read_word(lexer, word);
  if (!is_one_of(word, CLAUSES)) return false;
  while (is_blank(lexer->lookahead)) advance(lexer);
  return lexer->lookahead != ':';
}

/// At `(`: whether `(spec)` is followed by an operand, which makes `in(reg) x` an asm operand.
static bool asm_operand_ahead(TSLexer *lexer) {
  int depth = 0;
  do {
    int32_t c = lexer->lookahead;
    if (lexer->eof(lexer)) return false;
    advance(lexer);
    if (c == '(') depth++;
    if (c == ')') depth--;
    if (c == '"') skip_quoted(lexer, '"');
  } while (depth > 0);
  bool slash;
  skip_trivia(lexer, &slash);
  int32_t c = lexer->lookahead;
  return !slash && (is_word(c) || c == '&' || c == '*' || c == '-' || c == '(' || c == '"');
}

/// The words that are keywords only in front of one form.
static bool scan_word(TSLexer *lexer, const bool *valid) {
  char word[WORD_SIZE];
  bool slash;
  read_word(lexer, word);
  if (valid[MOVE] && strcmp(word, "move") == 0) {
    lexer->mark_end(lexer);
    skip_trivia(lexer, &slash);
    return !slash && lexer->lookahead == '|' && emit(lexer, MOVE);
  }
  if (valid[QUANTIFIER] && (strcmp(word, "forall") == 0 || strcmp(word, "exists") == 0)) {
    lexer->mark_end(lexer);
    skip_trivia(lexer, &slash);
    if (slash || !is_word_start(lexer->lookahead)) return false;
    read_word(lexer, word);
    skip_trivia(lexer, &slash);
    if (slash || !is_word_start(lexer->lookahead)) return false;
    read_word(lexer, word);
    return strcmp(word, "in") == 0 && emit(lexer, QUANTIFIER);
  }
  if (valid[ASM_DIRECTION] &&
      (strcmp(word, "in") == 0 || strcmp(word, "out") == 0 || strcmp(word, "inout") == 0)) {
    lexer->mark_end(lexer);
    while (is_blank(lexer->lookahead)) advance(lexer);
    return lexer->lookahead == '(' && asm_operand_ahead(lexer) && emit(lexer, ASM_DIRECTION);
  }
  return false;
}

/// After the condition of a directive: it ends unless an operator follows on the line.
static bool scan_directive_end(TSLexer *lexer) {
  lexer->mark_end(lexer);
  while (is_blank(lexer->lookahead)) lexer->advance(lexer, true);
  switch (lexer->lookahead) {
    case '=':
    case '!':
    case '<':
    case '>':
    case '&':
    case '|':
    case ')':
    case '(':
      return false;
    default:
      return emit(lexer, DIRECTIVE_END);
  }
}

void *tree_sitter_xlang_external_scanner_create(void) { return NULL; }
void tree_sitter_xlang_external_scanner_destroy(void *payload) { (void)payload; }
unsigned tree_sitter_xlang_external_scanner_serialize(void *payload, char *buffer) {
  (void)payload;
  (void)buffer;
  return 0;
}
void tree_sitter_xlang_external_scanner_deserialize(void *payload, const char *buffer,
                                                    unsigned length) {
  (void)payload;
  (void)buffer;
  (void)length;
}

bool tree_sitter_xlang_external_scanner_scan(void *payload, TSLexer *lexer, const bool *valid) {
  (void)payload;
  // During error recovery every token is valid. Only the line break is certain there, and it is
  // what lets the parser start again at the next statement.
  bool recovering = valid[ERROR_SENTINEL];
  if (valid[DIRECTIVE_END] && !recovering) return scan_directive_end(lexer);

  // Tokens without text (the line break, a clause) end here, right after the previous token.
  lexer->mark_end(lexer);
  bool touching = !is_blank(lexer->lookahead) && lexer->lookahead != '\n';
  while (is_blank(lexer->lookahead)) lexer->advance(lexer, true);

  bool line_end = lexer->lookahead == '\n' || lexer->eof(lexer);
  if (recovering) return lexer->lookahead == '\n' && emit(lexer, NEWLINE);

  if (valid[NEWLINE]) {
    if (lexer->lookahead == '}') return emit(lexer, NEWLINE);
    if (lexer->lookahead == '/') {
      advance(lexer);
      if (lexer->lookahead != '/') return false;
      line_end = true;
      while (!lexer->eof(lexer) && lexer->lookahead != '\n') advance(lexer);
      if (!valid[CLAUSE]) return emit(lexer, NEWLINE);
      // The clause or the body may stand on the next line; the comment is parsed first then.
      bool slash;
      skip_trivia(lexer, &slash);
      if (lexer->lookahead == '{') return false;
      if (is_word_start(lexer->lookahead) && clause_ahead(lexer)) return false;
      return emit(lexer, NEWLINE);
    }
    if (line_end && !valid[CLAUSE]) return emit(lexer, NEWLINE);
  }

  bool crossed = false;
  while (is_blank(lexer->lookahead) || lexer->lookahead == '\n') {
    crossed = true;
    lexer->advance(lexer, true);
  }
  int32_t c = lexer->lookahead;

  if (valid[CLAUSE] && is_word_start(c)) {
    if (clause_ahead(lexer)) return emit(lexer, CLAUSE);
    return valid[NEWLINE] && crossed && emit(lexer, NEWLINE);
  }
  if (valid[NEWLINE] && (crossed || lexer->eof(lexer)) && c != '{') {
    if (c == '/' && valid[CLAUSE]) {
      // A comment line between a signature and what follows it.
      bool slash;
      skip_trivia(lexer, &slash);
      if (lexer->lookahead == '{') return false;
      if (is_word_start(lexer->lookahead) && clause_ahead(lexer)) return false;
    }
    return emit(lexer, NEWLINE);
  }

  switch (c) {
    case '{':
      if (!valid[BODY_OPEN] && !valid[STRUCT_OPEN]) return false;
      advance(lexer);
      lexer->mark_end(lexer);
      if (valid[BODY_OPEN]) return emit(lexer, BODY_OPEN);
      return struct_literal_ahead(lexer) && emit(lexer, STRUCT_OPEN);
    case '<':
      if (!valid[EXPR_LT] && !valid[CAST_LT]) return false;
      advance(lexer);
      lexer->mark_end(lexer);
      if (!type_arguments_close(lexer)) return false;
      if (valid[CAST_LT]) return follows_cast_arguments(lexer) && emit(lexer, CAST_LT);
      return follows_expression_arguments(lexer) && emit(lexer, EXPR_LT);
    case '?':
      if (!valid[TRY] || !touching) return false;
      advance(lexer);
      lexer->mark_end(lexer);
      return propagates(lexer, valid[NEWLINE]) && emit(lexer, TRY);
    default:
      return is_word_start(c) && (valid[MOVE] || valid[QUANTIFIER] || valid[ASM_DIRECTION]) &&
             scan_word(lexer, valid);
  }
}
