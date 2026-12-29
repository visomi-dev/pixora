package main

import "core:fmt"
import "core:odin/ast"
import "core:odin/tokenizer"
import "core:path/filepath"
import "core:strings"
import "core:slice"

Name_Style :: enum {
	Snake,
	Ada,
	Screaming,
}

check_path :: proc(file: ^Source_File) {
	path := file.tree.fullpath
	pos := tokenizer.Pos {
		file = path,
		line = 1,
		column = 1,
	}
	stem := strings.trim_suffix(filepath.base(path), ".odin")

	check_name(file, pos, stem, .Snake, "file")
	generic_files := [?]string{"util", "utils", "helper", "helpers", "common", "misc", "miscellaneous", "stuff"}

	if slice.contains(generic_files[:], strings.to_lower(strings.trim_suffix(stem, "_test"))) {
		report(file, pos, .No_Generic_File, "Name the file for the concept it contains.")
	}

	generic_folders := [?]string {
		"scene",
		"scenes",
		"object",
		"objects",
		"component",
		"components",
		"service",
		"services",
		"util",
		"utils",
		"helper",
		"helpers",
		"type",
		"types",
		"interface",
		"interfaces",
		"model",
		"models",
		"controller",
		"controllers",
		"constants",
	}

	for part in strings.split(filepath.dir(path), "/") {
		if slice.contains(generic_folders[:], strings.to_lower(part)) {
			report(file, pos, .No_Generic_Folder, fmt.tprintf("Use a domain-specific folder name instead of %q.", part))
		}
	}
}

check_name :: proc(file: ^Source_File, pos: tokenizer.Pos, name: string, style: Name_Style, subject: string) {
	if matches_style(name, style) {
		return
	}

	styles := [Name_Style]string {
		.Snake = "snake_case",
		.Ada = "Ada_Case",
		.Screaming = "SCREAMING_SNAKE_CASE",
	}

	report(file, pos, .Naming, fmt.tprintf("Use %s for %s %q.", styles[style], subject, name))
}

matches_style :: proc(name: string, style: Name_Style) -> bool {
	if name == "_" {
		return true
	}

	name := strings.trim_prefix(name, "_") if style == .Snake else name
	at_word_start := true

	for ch, index in name {
		switch {
		case ch == '_':
			if at_word_start {
				return false
			}
		case ch >= '0' && ch <= '9':
			if index == 0 {
				return false
			}
		case:
			upper := style == .Screaming || style == .Ada && at_word_start
			first := 'A' if upper else 'a'

			if !is_ascii_letter(ch, first) { return false }
		}

		at_word_start = ch == '_'
	}

	return !at_word_start
}

check_ident :: proc(file: ^Source_File, expr: ^ast.Expr, style: Name_Style, subject: string) {
	if expr == nil {
		return
	}

	#partial switch node in expr.derived {
	case ^ast.Ident:
		check_name(file, node.pos, node.name, style, subject)
	case ^ast.Poly_Type:
		check_name(file, node.type.pos, node.type.name, .Ada, "type parameter")
	}
}

check_enum :: proc(file: ^Source_File, node: ^ast.Enum_Type) {
	for field in node.fields {
		if value, ok := field.derived.(^ast.Field_Value); ok {
			check_ident(file, value.field, .Ada, "enum member")
		} else {
			check_ident(file, field, .Ada, "enum member")
		}
	}
}

package_key :: proc(file: ^Source_File, name: string) -> Package_Name {
	return {filepath.dir(file.tree.fullpath), file.tree.pkg_name, name}
}

index_declarations :: proc(workspace: ^Workspace, file: ^Source_File, statements: []^ast.Stmt) {
	for statement in statements {
		#partial switch node in statement.derived {
		case ^ast.Value_Decl:
			index_value_decl(workspace, file, node)
		case ^ast.When_Stmt:
			index_conditional_declarations(workspace, file, node.body)
			index_conditional_declarations(workspace, file, node.else_stmt)
		}
	}
}

index_value_decl :: proc(workspace: ^Workspace, file: ^Source_File, node: ^ast.Value_Decl) {
	if node.is_mutable { return }

	for expr, index in node.values {
		if index < len(node.names) {
			workspace.declarations[package_key(file, ident_name(node.names[index]))] = expr
		}
	}
}

index_conditional_declarations :: proc(workspace: ^Workspace, file: ^Source_File, statement: ^ast.Stmt) {
	if statement == nil {
		return
	}

	if block, ok := statement.derived.(^ast.Block_Stmt); ok {
		index_declarations(workspace, file, block.stmts)
	} else {
		index_declarations(workspace, file, {statement})
	}
}

ident_name :: proc(expr: ^ast.Expr) -> string {
	if expr != nil {
		if name, ok := expr.derived.(^ast.Ident); ok {
			return name.name
		}
	}

	return ""
}

declaration_style :: proc(walk: ^Walk, expr: ^ast.Expr, seen: int = 0) -> Name_Style {
	if expr == nil {
		return .Screaming
	}

	#partial switch node in ast.unparen_expr(expr).derived {
	case ^ast.Proc_Lit, ^ast.Proc_Group:
		return .Snake
	case ^ast.Proc_Type,
	     ^ast.Struct_Type,
	     ^ast.Union_Type,
	     ^ast.Enum_Type,
	     ^ast.Bit_Set_Type,
	     ^ast.Bit_Field_Type,
	     ^ast.Distinct_Type,
	     ^ast.Array_Type,
	     ^ast.Dynamic_Array_Type,
	     ^ast.Map_Type,
	     ^ast.Pointer_Type,
	     ^ast.Multi_Pointer_Type,
	     ^ast.Matrix_Type,
	     ^ast.Fixed_Capacity_Dynamic_Array_Type,
	     ^ast.Typeid_Type,
	     ^ast.Helper_Type:
		return .Ada
	case ^ast.Ident:
		return ident_style(walk, node, seen)
	case ^ast.Selector_Expr:
		return selector_style(walk, node)
	case ^ast.Call_Expr:
		if declaration_style(walk, node.expr, seen + 1) == .Ada {
			return .Ada
		}
	}

	return .Screaming
}

ident_style :: proc(walk: ^Walk, ident: ^ast.Ident, seen: int) -> Name_Style {
	name := ident.name
	builtin_types := [?]string {
		"bool",
		"b8",
		"b16",
		"b32",
		"b64",
		"int",
		"uint",
		"uintptr",
		"i8",
		"i16",
		"i32",
		"i64",
		"i128",
		"u8",
		"u16",
		"u32",
		"u64",
		"u128",
		"f16",
		"f32",
		"f64",
		"complex32",
		"complex64",
		"complex128",
		"quaternion64",
		"quaternion128",
		"quaternion256",
		"rune",
		"string",
		"cstring",
		"rawptr",
		"any",
		"typeid",
		"i16le",
		"i32le",
		"i64le",
		"i128le",
		"u16le",
		"u32le",
		"u64le",
		"u128le",
		"f16le",
		"f32le",
		"f64le",
		"i16be",
		"i32be",
		"i64be",
		"i128be",
		"u16be",
		"u32be",
		"u64be",
		"u128be",
		"f16be",
		"f32be",
		"f64be",
	}

	if slice.contains(builtin_types[:], name) {
		return .Ada
	}

	if seen < 32 {
		if binding, ok := local_binding(walk.file, name, ident.pos.offset); ok {
			return declaration_style(walk, binding.value, seen + 1)
		}

		if value, ok := walk.workspace.declarations[package_key(walk.file, name)]; ok {
			return declaration_style(walk, value, seen + 1)
		}
	}

	return .Screaming
}

selector_style :: proc(walk: ^Walk, expr: ^ast.Selector_Expr) -> Name_Style {
	alias := ident_name(expr.expr)
	imported := false

	for declaration in walk.file.tree.imports {
		path := literal_path(declaration.relpath)
		name := declaration.name.text

		imported |= alias == (filepath.base(path) if name == "" else name)
	}

	if imported {
		// Imported symbols have no type information in the parser. Follow the exported spelling.
		switch {
		case matches_style(expr.field.name, .Snake):
			return .Snake
		case matches_style(expr.field.name, .Ada) && !matches_style(expr.field.name, .Screaming):
			return .Ada
		}
	}

	return .Screaming
}

byte_in :: proc(value: byte, characters: string) -> bool {
	for ch in transmute([]byte)characters {
		if ch == value {
			return true
		}
	}

	return false
}

is_ascii_letter :: proc(ch, first: rune) -> bool {
	return ch >= first && ch <= first + 25
}
