package main

import "core:odin/ast"
import "core:strings"

Statement_Kind :: enum {
	Other,
	Import,
	Declaration,
	Procedure,
	Conditional,
	Return,
}

check_statements :: proc(file: ^Source_File, statements: []^ast.Stmt) {
	if len(statements) < 2 {
		return
	}

	for next, index in statements[1:] {
		prev := statements[index]

		if needs_padding(statement_kind(prev), statement_kind(next)) &&
		   !has_blank_line(file, statement_end(prev), statement_start(next)) {
			report(file, next.pos, .Statement_Padding, "Separate these statements with a blank line.")
		}
	}
}

needs_padding :: proc(prev, next: Statement_Kind) -> bool {
	if prev == .Import {
		return next != .Import
	}

	if next == .Procedure || next == .Return || next == .Conditional || prev == .Conditional {
		return true
	}

	return prev == .Declaration && next != .Declaration
}

statement_kind :: proc(stmt: ^ast.Stmt) -> Statement_Kind {
	#partial switch node in stmt.derived {
	case ^ast.Import_Decl, ^ast.Foreign_Import_Decl:
		return .Import
	case ^ast.Defer_Stmt:
		return .Declaration
	case ^ast.Value_Decl:
		for value in node.values {
			if is_proc_value(value) {
				return .Procedure
			}
		}

		return .Declaration
	case ^ast.If_Stmt, ^ast.When_Stmt:
		return .Conditional
	case ^ast.Return_Stmt:
		return .Return
	case ^ast.Tag_Stmt:
		return statement_kind(node.stmt)
	}

	return .Other
}

statement_start :: proc(stmt: ^ast.Stmt) -> int {
	start := stmt.pos.line

	if decl, ok := stmt.derived.(^ast.Value_Decl); ok {
		for attribute in decl.attributes {
			start = min(start, attribute.pos.line)
		}
	}

	return start
}

statement_end :: proc(stmt: ^ast.Stmt) -> int {
	return stmt.end.line - int(stmt.end.column == 1 && stmt.end.line > stmt.pos.line)
}

is_test_file :: proc(file: ^Source_File) -> bool {
	return strings.has_suffix(file.tree.fullpath, "_test.odin")
}
