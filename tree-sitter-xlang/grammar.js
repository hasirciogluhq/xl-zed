/**
 * @file Tree-sitter grammar for xlang.
 *
 * The compiler's parser (https://github.com/hasirciogluhq/xlc, src/lang/parser, forms tagged
 * `@grammar`) is the authority; this grammar follows it. What the compiler decides by looking ahead
 * (a line break that ends a statement, `<` as type arguments, `{` as a struct literal, `?` as
 * propagation, the words that are keywords in one place only) is decided in src/scanner.c.
 * @license Apache-2.0
 */
/// <reference types="tree-sitter-cli/dsl" />
// @ts-check

const PREC = {
  ternary: 1,
  or: 2,
  and: 3,
  equality: 4,
  comparison: 5,
  additive: 6,
  multiplicative: 7,
  cast: 8,
  unary: 9,
  postfix: 10,
};

const commaSep1 = (rule) => seq(rule, repeat(seq(',', rule)), optional(','));
const commaSep = (rule) => optional(commaSep1(rule));

const KEYWORDS = [
  'fn', 'local', 'return', 'if', 'else', 'while', 'continue', 'break', 'do', 'switch', 'case',
  'default', 'defer', 'try', 'catch', 'unsafe', 'import', 'from', 'as', 'export', 'declare',
  'register', 'global', 'const', 'delete', 'struct', 'class', 'interface', 'impl', 'enum', 'type',
  'define', 'new', 'virtual', 'override', 'for', 'in', 'except',
];

const PUNCTUATION = [
  ',', ':', ':=', ';', '.', '..', '..=', '...', '->', '@', '!', '?', '~', '+', '-', '*', '/', '%',
  '&', '|', '^', '<', '>', '<=', '>=', '==', '!=', '&&', '||', '<<', '>>', '=', '+=', '-=', '*=',
  '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '++', '--',
];

const ASSIGN = ['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>='];

export default grammar({
  name: 'xlang',

  word: ($) => $.identifier,

  // The order is the `TokenType` enum of src/scanner.c.
  externals: ($) => [
    $._newline, // the end of a statement or declaration: a line break, or before `}` or the end
    $._body_open, // the `{` after a condition, where no struct literal may stand
    $._struct_open, // the `{` of a struct literal
    $._expr_lt, // the `<` of type arguments in an expression
    $._cast_lt, // the `<` of type arguments in the type after `as`
    $._try, // the `?` that propagates
    $._clause, // in front of `requires`, `ensures`, `invariant` and `decreases`
    $.asm_direction, // `in`, `out`, `inout` of an inline-asm operand
    $._move, // `move` in front of a closure
    $._quantifier, // `forall`, `exists`
    $._directive_end, // the end of an `#if` condition
    $._error_sentinel,
  ],

  extras: ($) => [/\s/, $.comment, $.doc_comment, $.directive],

  supertypes: ($) => [$._expression, $._type, $._statement],

  conflicts: ($) => [],

  rules: {
    source_file: ($) => repeat($._item),

    // ------------------------------------------------------------------------------------------
    // Comments and conditional compilation

    comment: (_) => token(prec(-1, /\/\/[^\n]*/)),
    doc_comment: (_) => token(/\/\/\/[^\n]*/),

    // Both branches of an `#if` stay in the tree, so a directive is an extra like a comment.
    directive: ($) =>
      choice(
        '#else',
        '#endif',
        seq(choice('#if', '#elif', '#ifdef', '#ifndef', '#error'), $._condition, $._directive_end),
      ),

    _condition: ($) =>
      choice(
        $.identifier,
        $.string,
        $.integer,
        $.boolean,
        alias($._defined, $.call_expression),
        alias($._condition_unary, $.unary_expression),
        alias($._condition_binary, $.binary_expression),
        alias($._condition_group, $.parenthesized_expression),
      ),
    _defined: ($) => seq($.identifier, '(', $.identifier, ')'),
    _condition_unary: ($) => prec(PREC.unary, seq('!', $._condition)),
    _condition_group: ($) => seq('(', $._condition, ')'),
    _condition_binary: ($) =>
      choice(
        prec.left(PREC.or, seq($._condition, '||', $._condition)),
        prec.left(PREC.and, seq($._condition, '&&', $._condition)),
        prec.left(PREC.equality, seq($._condition, choice('==', '!='), $._condition)),
        prec.left(PREC.comparison, seq($._condition, choice('<', '<=', '>', '>='), $._condition)),
      ),

    // ------------------------------------------------------------------------------------------
    // Attributes and modifiers

    attribute: ($) =>
      prec.right(seq('@', field('name', $.identifier), optional($.attribute_arguments))),
    attribute_arguments: ($) =>
      seq(alias(token.immediate('('), '('), commaSep($._attribute_argument), ')'),
    _attribute_argument: ($) =>
      choice($._attribute_value, seq(field('key', $.identifier), '=', $._attribute_value)),
    _attribute_value: ($) =>
      choice(
        $.identifier,
        $.primitive_type,
        $.boolean,
        $.integer,
        seq('-', $.integer),
        $.string,
        seq($.identifier, $.attribute_arguments),
      ),

    modifier: ($) =>
      choice(
        prec.right(seq('export', optional(seq('(', field('abi', $.identifier), ')')))),
        'declare',
        prec.right(seq('register', optional(seq('(', field('role', $.identifier), ')')))),
      ),

    // ------------------------------------------------------------------------------------------
    // Items

    _item: ($) => choice($.attribute, seq(repeat($.modifier), $._declaration), $.export_from),

    _declaration: ($) =>
      choice(
        $.function_declaration,
        $.function_alias,
        $.global_declaration,
        $.const_declaration,
        $.struct_declaration,
        $.class_declaration,
        $.interface_declaration,
        $.impl_declaration,
        $.enum_declaration,
        $.type_alias,
        $.define_declaration,
        $.macro_declaration,
        $.import_declaration,
        $.item_call,
      ),

    function_declaration: ($) =>
      seq(
        optional(choice('unsafe', 'ghost')),
        'fn',
        choice(
          seq(field('name', choice($.identifier, $.operator_name)), optional($.type_parameters)),
          seq(
            field('name', alias('<<', $.operator_name)),
            alias($._type_parameters_tail, $.type_parameters),
          ),
        ),
        $._function_tail,
      ),

    _function_tail: ($) =>
      seq(
        field('parameters', $.parameters),
        optional(seq('->', field('return_type', $._type))),
        choice(
          field('body', $.block),
          $._newline,
          seq(
            repeat1($.contract_clause),
            choice(field('body', alias($._body, $.block)), $._newline),
          ),
        ),
      ),

    contract_clause: ($) => seq($._clause, choice('requires', 'ensures'), $._expression),

    operator_name: (_) =>
      choice(
        '+', '-', '*', '/', '%', '&', '|', '^', '<<', '>>', '==', '!=', '<', '<=', '>', '>=', '!',
        '~', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=', '++', '--',
        prec.right(seq('[', ']', optional('='))),
        seq('(', ')'),
      ),

    parameters: ($) => seq('(', commaSep($._parameter), ')'),
    _parameter: ($) => choice($.self_parameter, $.pack_parameter, $.parameter),
    self_parameter: ($) => seq($.self, optional(seq(':', field('type', $._type)))),
    pack_parameter: ($) => seq('..', field('name', $.identifier)),
    parameter: ($) =>
      seq(repeat($.attribute), field('name', $.identifier), ':', field('type', $._type)),

    type_parameters: ($) => seq('<', $._type_parameters_tail),
    _type_parameters_tail: ($) => seq(commaSep($.type_parameter), '>'),
    type_parameter: ($) =>
      seq(
        field('name', $.identifier),
        optional(seq(':', $._type_path, repeat(seq('+', $._type_path)))),
      ),

    function_alias: ($) =>
      seq('fn', field('name', $.identifier), '=', field('target', $._path), $._newline),
    _path: ($) => seq($.identifier, repeat(seq('.', $.identifier))),

    global_declaration: ($) =>
      seq(
        'global',
        field('name', $.identifier),
        ':',
        field('type', $._type),
        optional(seq('=', field('value', $._expression))),
        $._newline,
      ),

    const_declaration: ($) =>
      seq(
        'const',
        field('name', $.identifier),
        optional(seq(':', field('type', $._type))),
        '=',
        field('value', $._expression),
        $._newline,
      ),

    struct_declaration: ($) =>
      seq(
        'struct',
        field('name', $.identifier),
        optional($.type_parameters),
        choice(field('body', $.struct_body), $._newline),
      ),
    struct_body: ($) => seq('{', repeat(choice($.attribute, $.field_declaration)), '}'),
    field_declaration: ($) =>
      seq(field('name', $.identifier), ':', field('type', $._type), $._separator),
    _separator: ($) => choice(',', $._newline),

    class_declaration: ($) =>
      seq(
        'class',
        field('name', $.identifier),
        optional($.type_parameters),
        optional(seq(':', field('base', $._type_path))),
        choice(field('body', $.class_body), $._newline),
      ),
    class_body: ($) =>
      seq(
        '{',
        repeat(choice($.attribute, $.field_declaration, $.method_declaration, $.class_invariant)),
        '}',
      ),
    class_invariant: ($) => seq($._clause, 'invariant', $._expression, $._separator),

    method_declaration: ($) =>
      seq(
        optional(choice('virtual', 'override')),
        optional('unsafe'),
        'fn',
        choice(
          seq(field('name', choice($.identifier, $.operator_name)), optional($.type_parameters)),
          seq(
            field('name', alias('<<', $.operator_name)),
            alias($._type_parameters_tail, $.type_parameters),
          ),
        ),
        $._function_tail,
      ),

    interface_declaration: ($) =>
      seq(
        'interface',
        field('name', $.identifier),
        optional($.type_parameters),
        optional(seq(':', field('base', $._type_path))),
        choice(field('body', $.method_list), $._newline),
      ),
    method_list: ($) => seq('{', repeat(choice($.attribute, $.method_declaration)), '}'),

    impl_declaration: ($) =>
      seq(
        'impl',
        optional($.type_parameters),
        choice(
          field('type', $._type),
          seq(field('interface', $._type_path), 'for', field('type', $._type)),
        ),
        field('body', $.method_list),
      ),

    enum_declaration: ($) =>
      seq(
        'enum',
        field('name', $.identifier),
        optional($.type_parameters),
        optional(seq(':', field('underlying', $._type))),
        field('body', $.enum_body),
      ),
    enum_body: ($) => seq('{', repeat(choice($.attribute, $.enum_member)), '}'),
    enum_member: ($) =>
      seq(
        field('name', $.identifier),
        optional(
          choice(seq('(', commaSep($._type), ')'), seq('=', field('value', $._expression))),
        ),
        $._separator,
      ),

    type_alias: ($) =>
      seq(
        'type',
        field('name', $.identifier),
        optional($.type_parameters),
        '=',
        field('value', $._type),
        $._newline,
      ),

    define_declaration: ($) =>
      seq('define', field('name', $.identifier), '=', field('value', $._expression), $._newline),

    macro_declaration: ($) =>
      seq(
        choice('macro', 'define'),
        field('name', $.identifier),
        field('parameters', $.macro_parameters),
        field('body', alias($._token_braces, $.token_tree)),
      ),
    macro_parameters: ($) => seq('(', commaSep($.macro_parameter), ')'),
    macro_parameter: ($) =>
      seq(field('name', $.identifier), ':', field('kind', $.macro_kind), optional('...')),
    macro_kind: (_) => choice('expr', 'type', 'ident', 'block', 'items'),

    import_declaration: ($) =>
      seq(
        choice(
          seq('from', field('module', $._module), 'import', $._import_names),
          seq('import', field('module', $.string), optional(seq('as', field('alias', $.identifier)))),
          seq('import', $._import_star, 'from', field('module', $._module)),
          seq('import', $._import_names, 'from', field('module', $._module)),
        ),
        $._newline,
      ),
    _import_star: ($) => seq('*', optional(seq('as', field('alias', $.identifier)))),
    _import_names: ($) => seq($.import_name, repeat(seq(',', $.import_name))),
    import_name: ($) =>
      seq(field('name', $.identifier), optional(seq('as', field('alias', $.identifier)))),
    _module: ($) => choice($.string, $.module_path),
    module_path: (_) => /[A-Za-z_][A-Za-z0-9_]*(\/[A-Za-z_][A-Za-z0-9_]*)*/,

    export_from: ($) =>
      seq(
        'export',
        choice(
          seq(
            $._import_star,
            'from',
            field('module', $._module),
            optional(seq('except', $._import_names)),
          ),
          seq('{', commaSep($.import_name), '}', 'from', field('module', $._module)),
        ),
        $._newline,
      ),

    // `staticAssert(...)`, `name!(...)`
    item_call: ($) => seq(choice($.call_expression, $.macro_invocation), $._newline),

    // ------------------------------------------------------------------------------------------
    // Types

    _type: ($) =>
      choice(
        $.primitive_type,
        $._type_path,
        $.pointer_type,
        $.slice_type,
        $.array_type,
        $.tuple_type,
        $.function_type,
      ),

    primitive_type: (_) =>
      choice(
        'i8', 'i16', 'i32', 'i64', 'isize', 'u8', 'u16', 'u32', 'u64', 'usize', 'f32', 'f64',
        'bool', 'void', 'never', 'str',
      ),

    _type_path: ($) => choice($._type_name, $.generic_type),
    _type_name: ($) => choice(alias($.identifier, $.type_identifier), $.qualified_type),
    qualified_type: ($) =>
      seq(
        repeat1(prec(1, seq(field('module', $.identifier), '.'))),
        field('name', alias($.identifier, $.type_identifier)),
      ),
    generic_type: ($) =>
      prec(1, seq(field('type', $._type_name), field('arguments', $.type_arguments))),
    type_arguments: ($) => prec(1, seq('<', commaSep($._type), '>')),

    pointer_type: ($) => seq('*', $._type),
    slice_type: ($) => prec(1, seq('[', ']', optional('mut'), $._type)),
    array_type: ($) => seq('[', $._type, ';', field('length', $._expression), ']'),
    tuple_type: ($) => seq('(', commaSep($._type), ')'),
    function_type: ($) =>
      prec.right(seq('fn', '(', commaSep($._type), ')', optional(seq('->', $._type)))),

    // The type after `as`: a `<` after a name may be a comparison (`x as Idx < n`).
    _cast_type: ($) =>
      choice(
        $.primitive_type,
        $._type_name,
        alias($._cast_generic, $.generic_type),
        alias($._cast_pointer, $.pointer_type),
        alias($._cast_slice, $.slice_type),
        $.array_type,
        $.tuple_type,
        $.function_type,
      ),
    _cast_generic: ($) =>
      seq(field('type', $._type_name), field('arguments', alias($._cast_arguments, $.type_arguments))),
    _cast_arguments: ($) => seq(alias($._cast_lt, '<'), commaSep($._type), '>'),
    _cast_pointer: ($) => seq('*', $._cast_type),
    _cast_slice: ($) => seq('[', ']', optional('mut'), $._cast_type),

    // ------------------------------------------------------------------------------------------
    // Statements

    block: ($) => seq('{', repeat($._statement), '}'),
    // A block after a condition. `{` is a token of its own there, so `if x { }` is no literal.
    _body: ($) => seq(alias($._body_open, '{'), repeat($._statement), '}'),

    _statement: ($) =>
      choice(
        $.attribute,
        $.local_statement,
        $.const_statement,
        $.delete_statement,
        $.return_statement,
        $.break_statement,
        $.continue_statement,
        $.if_statement,
        $.while_statement,
        $.do_statement,
        $.for_statement,
        $.labeled_statement,
        $.switch_statement,
        $.defer_statement,
        $.try_statement,
        $.unsafe_block,
        $.block,
        $.assignment_statement,
        $.update_statement,
        $.expression_statement,
      ),

    local_statement: ($) => seq($._local, $._newline),
    _local: ($) =>
      seq(
        'local',
        choice(
          seq($.tuple_pattern, '=', field('value', $._expression)),
          seq(
            field('name', $.identifier),
            choice(
              seq(':', field('type', $._type), optional(seq('=', field('value', $._expression)))),
              seq(choice('=', ':='), field('value', $._expression)),
            ),
          ),
        ),
      ),
    tuple_pattern: ($) => seq('(', commaSep1(field('name', $.identifier)), ')'),

    const_statement: ($) =>
      seq(
        'const',
        field('name', $.identifier),
        optional(seq(':', field('type', $._type))),
        '=',
        field('value', $._expression),
        $._newline,
      ),
    delete_statement: ($) => seq('delete', $._expression, $._newline),
    return_statement: ($) => seq('return', optional($._expression), $._newline),
    break_statement: ($) => seq('break', optional($.label), $._newline),
    continue_statement: ($) => seq('continue', optional($.label), $._newline),
    label: ($) => $.identifier,

    if_statement: ($) =>
      prec.right(
        seq(
          'if',
          field('condition', $._expression),
          field('consequence', alias($._body, $.block)),
          optional(seq('else', field('alternative', choice($.if_statement, $.block)))),
        ),
      ),

    loop_clause: ($) => seq($._clause, choice('invariant', 'decreases'), $._expression),
    _loop_body: ($) => seq(repeat($.loop_clause), field('body', alias($._body, $.block))),
    while_statement: ($) => seq('while', field('condition', $._expression), $._loop_body),
    do_statement: ($) =>
      seq('do', field('body', $.block), 'while', field('condition', $._expression), $._newline),
    for_statement: ($) => seq('for', choice($._for_in, $._for_clauses), $._loop_body),
    _for_in: ($) =>
      seq(
        field('name', $.identifier),
        optional(seq(',', field('index', $.identifier))),
        'in',
        field('value', choice($._expression, $.range)),
      ),
    range: ($) => seq($._expression, choice('..', '..='), $._expression),
    _for_clauses: ($) =>
      seq(
        optional(field('initializer', choice(alias($._local, $.local_statement), $._simple))),
        ';',
        optional(field('condition', $._expression)),
        ';',
        optional(field('step', $._simple)),
      ),
    _simple: ($) =>
      choice(
        $._expression,
        alias($._assignment, $.assignment_statement),
        alias($._update, $.update_statement),
      ),

    labeled_statement: ($) =>
      seq($.label, ':', choice($.while_statement, $.do_statement, $.for_statement)),

    switch_statement: ($) =>
      seq(
        'switch',
        optional(field('value', $._expression)),
        alias($._body_open, '{'),
        repeat(choice($.switch_case, $.switch_default)),
        '}',
      ),
    switch_case: ($) =>
      seq(
        'case',
        $._expression,
        repeat(seq(',', $._expression)),
        field('body', alias($._body, $.block)),
      ),
    switch_default: ($) => seq('default', field('body', $.block)),

    defer_statement: ($) => seq('defer', $._statement),
    try_statement: ($) =>
      seq(
        'try',
        field('body', $.block),
        'catch',
        optional(field('error', $.identifier)),
        field('handler', $.block),
      ),
    unsafe_block: ($) => seq('unsafe', $.block),

    assignment_statement: ($) => seq($._assignment, $._newline),
    _assignment: ($) =>
      seq(
        field('left', $._expression),
        field('operator', choice(...ASSIGN)),
        field('right', $._expression),
      ),
    update_statement: ($) => seq($._update, $._newline),
    _update: ($) => seq($._expression, field('operator', choice('++', '--'))),
    expression_statement: ($) => seq($._expression, $._newline),

    // ------------------------------------------------------------------------------------------
    // Expressions

    _expression: ($) =>
      choice(
        $.identifier,
        $.self,
        $.primitive_type,
        $.integer,
        $.float,
        $.string,
        $.byte,
        $.boolean,
        $.nil,
        $.ternary_expression,
        $.unsafe_expression,
        $.binary_expression,
        $.unary_expression,
        $.cast_expression,
        $.call_expression,
        $.macro_invocation,
        $.index_expression,
        $.slice_expression,
        $.field_expression,
        $.generic_expression,
        $.try_expression,
        $.struct_expression,
        $.new_expression,
        $.parenthesized_expression,
        $.tuple_expression,
        $.array_expression,
        $.slice_type,
        $.function_expression,
        $.closure_expression,
        $.quantifier_expression,
      ),

    ternary_expression: ($) =>
      prec.right(
        PREC.ternary,
        seq(
          field('condition', $._expression),
          '?',
          field('consequence', $._expression),
          ':',
          field('alternative', $._expression),
        ),
      ),
    unsafe_expression: ($) => prec.right(0, seq('unsafe', $._expression)),

    binary_expression: ($) =>
      choice(
        ...[
          [PREC.or, '||'],
          [PREC.and, '&&'],
          [PREC.equality, choice('==', '!=')],
          [PREC.comparison, choice('<', '<=', '>', '>=')],
          [PREC.additive, choice('+', '-', '|', '^')],
          [PREC.multiplicative, choice('*', '/', '%', '<<', '>>', '&')],
        ].map(([level, operator]) =>
          prec.left(
            level,
            seq(
              field('left', $._expression),
              field('operator', operator),
              field('right', $._expression),
            ),
          ),
        ),
      ),
    unary_expression: ($) =>
      prec.right(
        PREC.unary,
        seq(field('operator', choice('-', '!', '~', '*', '&', '&&')), $._expression),
      ),
    cast_expression: ($) =>
      prec.left(PREC.cast, seq(field('value', $._expression), 'as', field('type', $._cast_type))),

    call_expression: ($) =>
      prec(PREC.postfix, seq(field('function', $._expression), field('arguments', $.arguments))),
    arguments: ($) =>
      seq('(', commaSep(choice($._expression, $.spread_argument, $.asm_operand)), ')'),
    spread_argument: ($) => seq('..', $.identifier),
    asm_operand: ($) => seq($.asm_direction, '(', $._expression, ')', $._expression),

    macro_invocation: ($) =>
      prec(
        PREC.postfix,
        seq(
          field('macro', choice($.identifier, $.field_expression)),
          alias(token.immediate('!'), '!'),
          field('arguments', alias($._macro_arguments, $.token_tree)),
        ),
      ),
    _macro_arguments: ($) => seq(alias(token.immediate('('), '('), repeat($._token), ')'),

    index_expression: ($) =>
      prec(PREC.postfix, seq(field('value', $._expression), '[', field('index', $._expression), ']')),
    slice_expression: ($) =>
      prec(
        PREC.postfix,
        seq(
          field('value', $._expression),
          '[',
          optional(field('start', $._expression)),
          '..',
          optional(field('end', $._expression)),
          ']',
        ),
      ),
    field_expression: ($) =>
      prec(
        PREC.postfix,
        seq(
          field('value', $._expression),
          '.',
          field('field', choice(alias($.identifier, $.field_identifier), $.tuple_index)),
        ),
      ),
    tuple_index: (_) => /[0-9]+/,
    generic_expression: ($) =>
      prec(
        PREC.postfix,
        seq(
          field('value', choice($.identifier, $.field_expression)),
          field('arguments', alias($._expr_arguments, $.type_arguments)),
        ),
      ),
    _expr_arguments: ($) => seq(alias($._expr_lt, '<'), commaSep($._type), '>'),
    try_expression: ($) => prec(PREC.postfix, seq($._expression, alias($._try, '?'))),

    struct_expression: ($) =>
      prec(
        PREC.postfix,
        seq(
          field('type', choice($.identifier, $.field_expression, $.generic_expression)),
          field('body', alias($._struct_fields, $.field_initializers)),
        ),
      ),
    _struct_fields: ($) => seq(alias($._struct_open, '{'), repeat($.field_initializer), '}'),
    field_initializers: ($) => seq('{', repeat($.field_initializer), '}'),
    field_initializer: ($) =>
      seq(field('name', $.identifier), ':', field('value', $._expression), $._separator),

    new_expression: ($) =>
      seq(
        'new',
        optional(seq('(', field('place', $._expression), ')')),
        field('type', choice($.primitive_type, $._type_path, $.pointer_type, $.array_type)),
        choice(field('arguments', $.arguments), field('body', $.field_initializers)),
      ),

    parenthesized_expression: ($) => seq('(', $._expression, ')'),
    tuple_expression: ($) =>
      seq('(', optional(seq($._expression, ',', commaSep($._expression))), ')'),
    array_expression: ($) =>
      choice(
        seq('[', commaSep($._expression), ']'),
        seq('[', $._expression, ';', field('length', $._expression), ']'),
      ),

    function_expression: ($) =>
      seq(
        'fn',
        field('parameters', $.parameters),
        optional(seq('->', field('return_type', $._type))),
        field('body', $.block),
      ),

    closure_expression: ($) =>
      prec.right(
        0,
        seq(
          optional(alias($._move, 'move')),
          choice('||', field('parameters', $.closure_parameters)),
          choice(
            seq('->', field('return_type', $._type), field('body', $.block)),
            field('body', choice($.block, $._expression)),
          ),
        ),
      ),
    closure_parameters: ($) => seq('|', commaSep($.closure_parameter), '|'),
    closure_parameter: ($) =>
      seq(field('name', $.identifier), optional(seq(':', field('type', $._type)))),

    quantifier_expression: ($) =>
      seq(
        alias($._quantifier, $.quantifier),
        field('name', $.identifier),
        'in',
        $.range,
        alias($._body_open, '{'),
        field('condition', $._expression),
        '}',
      ),

    // ------------------------------------------------------------------------------------------
    // Raw tokens: macro bodies and the arguments of a macro call

    token_tree: ($) => choice($._token_parens, $._token_brackets, $._token_braces),
    _token_parens: ($) => seq('(', repeat($._token), ')'),
    _token_brackets: ($) => seq('[', repeat($._token), ']'),
    _token_braces: ($) => seq('{', repeat($._token), '}'),
    _token: ($) =>
      choice(
        $.token_tree,
        $.identifier,
        $.self,
        $.primitive_type,
        $.integer,
        $.float,
        $.string,
        $.byte,
        $.boolean,
        $.nil,
        ...KEYWORDS,
        ...PUNCTUATION,
      ),

    // ------------------------------------------------------------------------------------------
    // Literals and names

    identifier: (_) => /[A-Za-z_][A-Za-z0-9_]*/,
    self: (_) => 'self',
    nil: (_) => 'nil',
    boolean: (_) => choice('true', 'false'),
    integer: (_) => /0[xX][0-9a-fA-F_]+|0[bB][01_]+|0[oO][0-7_]+|[0-9][0-9_]*/,
    float: (_) => /[0-9][0-9_]*(\.[0-9][0-9_]*([eE][+-]?[0-9]+)?|[eE][+-]?[0-9]+)/,
    byte: (_) => /b'(\\x[0-9a-fA-F]{2}|\\[^x\n]|[^'\\\n])'/,
    string: ($) =>
      seq(
        '"',
        repeat(choice($.string_content, $.escape_sequence)),
        alias(token.immediate('"'), '"'),
      ),
    string_content: (_) => token.immediate(prec(1, /[^"\\\n]+/)),
    escape_sequence: (_) => token.immediate(/\\(x[0-9a-fA-F]{2}|[^x\n])/),
  },
});
