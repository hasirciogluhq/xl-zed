(function_declaration
  body: (_
    "{"
    (_)* @function.inside
    "}")) @function.around

(method_declaration
  body: (_
    "{"
    (_)* @function.inside
    "}")) @function.around

(function_expression
  body: (_
    "{"
    (_)* @function.inside
    "}")) @function.around

(struct_declaration
  body: (_
    "{"
    (_)* @class.inside
    "}")) @class.around

(class_declaration
  body: (_
    "{"
    (_)* @class.inside
    "}")) @class.around

(interface_declaration
  body: (_
    "{"
    (_)* @class.inside
    "}")) @class.around

(impl_declaration
  body: (_
    "{"
    (_)* @class.inside
    "}")) @class.around

(enum_declaration
  body: (_
    "{"
    (_)* @class.inside
    "}")) @class.around

[
  (comment)
  (doc_comment)
]+ @comment.around
