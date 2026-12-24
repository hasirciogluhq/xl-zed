(attribute) @annotation

(doc_comment) @annotation

(function_declaration
  [
    "unsafe"
    "ghost"
  ]? @context
  "fn" @context
  name: (_) @name) @item

(method_declaration
  [
    "virtual"
    "override"
  ]? @context
  "fn" @context
  name: (_) @name) @item

(function_alias
  "fn" @context
  name: (_) @name) @item

(struct_declaration
  "struct" @context
  name: (_) @name) @item

(class_declaration
  "class" @context
  name: (_) @name) @item

(interface_declaration
  "interface" @context
  name: (_) @name) @item

(impl_declaration
  "impl" @context
  interface: (_)? @name
  "for"? @context
  type: (_) @name) @item

(enum_declaration
  "enum" @context
  name: (_) @name) @item

(enum_member
  name: (_) @name) @item

(field_declaration
  name: (_) @name) @item

(type_alias
  "type" @context
  name: (_) @name) @item

(global_declaration
  "global" @context
  name: (_) @name) @item

(const_declaration
  "const" @context
  name: (_) @name) @item

(define_declaration
  "define" @context
  name: (_) @name) @item

(macro_declaration
  [
    "macro"
    "define"
  ] @context
  name: (_) @name) @item
