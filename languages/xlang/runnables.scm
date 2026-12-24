; The program of a file: `@entry fn main`
((attribute
  name: (identifier) @_attribute
  (#eq? @_attribute "entry"))
  .
  [
    (attribute)
    (comment)
    (doc_comment)
  ]*
  .
  (function_declaration
    name: (_) @run)
  (#set! tag xl-main))

; An inline test: `@test fn name`
((attribute
  name: (identifier) @_attribute
  (#eq? @_attribute "test"))
  .
  [
    (attribute)
    (comment)
    (doc_comment)
  ]*
  .
  (function_declaration
    name: (_) @run @name)
  (#set! tag xl-test))
