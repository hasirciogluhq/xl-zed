; Later patterns win over earlier ones for the same node.

; Names

(identifier) @variable
(field_identifier) @property
(tuple_index) @property
(type_identifier) @type
(primitive_type) @type.builtin
(self) @variable.special
(label) @label
(label (identifier) @label)

; An identifier in an expression is a type or an enum when it is written like one.
((identifier) @type
  (#match? @type "^[A-Z][A-Za-z0-9_]*[a-z][A-Za-z0-9_]*$"))
((identifier) @constant
  (#match? @constant "^[A-Z][A-Z0-9_]*$"))

(global_declaration name: (identifier) @variable)
(const_declaration name: (identifier) @constant)
(const_statement name: (identifier) @constant)
(define_declaration name: (identifier) @constant)

(parameter name: (identifier) @variable.parameter)
(pack_parameter name: (identifier) @variable.parameter)
(closure_parameter name: (identifier) @variable.parameter)
(macro_parameter name: (identifier) @variable.parameter)

(field_declaration name: (identifier) @property)
(field_initializer name: (identifier) @property)

(struct_declaration name: (identifier) @type)
(class_declaration name: (identifier) @type)
(interface_declaration name: (identifier) @type)
(enum_declaration name: (identifier) @enum @type)
(type_alias name: (identifier) @type)
(type_parameter name: (identifier) @type)
(enum_member name: (identifier) @variant)
(qualified_type module: (identifier) @variable)

; Functions

(function_declaration name: (identifier) @function)
(method_declaration name: (identifier) @function)
(function_alias name: (identifier) @function)
(operator_name) @function
(macro_declaration name: (identifier) @function)

(call_expression function: (identifier) @function)
(call_expression
  function: (field_expression field: (field_identifier) @function))
(call_expression
  function: (generic_expression value: (identifier) @function))
(call_expression
  function: (generic_expression
    value: (field_expression field: (field_identifier) @function)))

; `Type(args)` runs the constructor.
((call_expression function: (identifier) @type)
  (#match? @type "^[A-Z]"))
((call_expression function: (generic_expression value: (identifier) @type))
  (#match? @type "^[A-Z]"))
(struct_expression type: (identifier) @type)
(struct_expression type: (generic_expression value: (identifier) @type))

(macro_invocation
  macro: (identifier) @function
  "!" @function)
(macro_invocation
  macro: (field_expression field: (field_identifier) @function)
  "!" @function)

((call_expression function: (identifier) @function.builtin)
  (#match? @function.builtin "^(syscall|sizeOf|alignOf|offsetOf|staticAssert|__builtin_[A-Za-z0-9]+)$"))

; Attributes and conditional compilation

(attribute "@" @attribute name: (identifier) @attribute)
(attribute_arguments key: (identifier) @property)

[
  "#if"
  "#elif"
  "#else"
  "#endif"
  "#ifdef"
  "#ifndef"
  "#error"
] @keyword @preproc

; Keywords

[
  "as"
  "break"
  "case"
  "catch"
  "class"
  "const"
  "continue"
  "declare"
  "decreases"
  "default"
  "defer"
  "define"
  "delete"
  "do"
  "else"
  "ensures"
  "enum"
  "except"
  "export"
  "fn"
  "for"
  "from"
  "ghost"
  "global"
  "if"
  "impl"
  "import"
  "in"
  "interface"
  "invariant"
  "local"
  "macro"
  "move"
  "mut"
  "new"
  "override"
  "register"
  "requires"
  "return"
  "struct"
  "switch"
  "try"
  "type"
  "unsafe"
  "virtual"
  "while"
] @keyword

(quantifier) @keyword
(asm_direction) @keyword
(modifier abi: (identifier) @keyword)
(modifier role: (identifier) @attribute)
(macro_kind) @type.builtin

; Literals

(string) @string
(escape_sequence) @string.escape
(byte) @string.special
(integer) @number
(float) @number
(boolean) @boolean
(nil) @constant.builtin
(module_path) @string

(comment) @comment
(doc_comment) @comment.doc

; Operators and punctuation

[
  "!"
  "!="
  "%"
  "%="
  "&"
  "&&"
  "&="
  "*"
  "*="
  "+"
  "++"
  "+="
  "-"
  "--"
  "-="
  "->"
  ".."
  "..."
  "..="
  "/"
  "/="
  ":="
  "<"
  "<<"
  "<<="
  "<="
  "="
  "=="
  ">"
  ">="
  ">>"
  ">>="
  "?"
  "^"
  "^="
  "|"
  "|="
  "||"
  "~"
] @operator

[
  ","
  "."
  ":"
  ";"
] @punctuation.delimiter

[
  "("
  ")"
  "["
  "]"
  "{"
  "}"
] @punctuation.bracket

(type_arguments ["<" ">"] @punctuation.bracket)
(type_parameters ["<" ">"] @punctuation.bracket)
(closure_parameters "|" @punctuation.bracket)
(macro_invocation "!" @function)
