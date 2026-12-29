package main

import "core:odin/ast"

Walk :: struct {
	workspace: ^Workspace,
	file:      ^Source_File,
	stack:     [dynamic]Frame,
}

Frame :: struct {
	node:      ^ast.Node,
	depth:     int,
	callbacks: int,
	metric:    ^Proc_Metric,
}

Proc_Metric :: struct {
	node:       ^ast.Proc_Lit,
	complexity: int,
}

walk_file :: proc(workspace: ^Workspace, file: ^Source_File) {
	walk := Walk{workspace = workspace, file = file}
	visitor := ast.Visitor{visit = visit_node, data = &walk}

	ast.walk(&visitor, file.tree)
}

visit_node :: proc(visitor: ^ast.Visitor, node: ^ast.Node) -> ^ast.Visitor {
	walk := cast(^Walk)visitor.data

	if node == nil {
		exit_node(walk)

		return visitor
	}

	parent := peek(walk)
	frame := Frame{node = node}

	if len(walk.stack) > 0 {
		frame = walk.stack[len(walk.stack) - 1]
		frame.node = node
	}

	inspect_node(walk, node, parent)
	update_metrics(walk, &frame, parent)
	append(&walk.stack, frame)

	return visitor
}

exit_node :: proc(walk: ^Walk) {
	frame := pop(&walk.stack)

	if frame.metric != nil && frame.node == &frame.metric.node.expr_base {
		check_complexity(walk.file, frame.metric)
	}
}

peek :: proc(walk: ^Walk) -> ^ast.Node {
	return walk.stack[len(walk.stack) - 1].node if len(walk.stack) > 0 else nil
}

// The dispatch keeps rule checks independent and lets Odin's walker own the traversal.
// odin-lint-disable-next-line complexity -- Each AST alternative delegates to a separate check.
inspect_node :: proc(walk: ^Walk, node, parent: ^ast.Node) {
	#partial switch value in node.derived {
	case ^ast.Import_Decl:
		check_import(walk, value)
	case ^ast.Foreign_Import_Decl:
		check_foreign_import(walk, value)
	case ^ast.Value_Decl:
		check_declaration(walk, value)
	case ^ast.Ident:
		record_reference(walk, value, parent)
	case ^ast.Field:
		for name in value.names {
			check_ident(walk.file, name, .Snake, "field or parameter")
			record_parameter(walk, name)
		}
	case ^ast.Bit_Field_Field:
		check_ident(walk.file, value.name, .Snake, "bit field")
	case ^ast.Enum_Type:
		check_enum(walk.file, value)
	case ^ast.Range_Stmt:
		check_range_names(walk, value)
	case ^ast.Type_Switch_Stmt:
		check_type_switch_name(walk, value)
	case ^ast.Proc_Type:
		check_params(walk.file, value)
	case ^ast.Proc_Lit:
		check_proc_body(walk.file, value)
	case ^ast.Block_Stmt:
		check_statements(walk.file, value.stmts)
	case ^ast.Case_Clause:
		check_statements(walk.file, value.body)
	case ^ast.If_Stmt:
		check_if(walk.file, value)
	case ^ast.When_Stmt:
		check_when(walk.file, value)
	case ^ast.Binary_Expr:
		check_logical_nesting(walk, value)
	case ^ast.Ternary_If_Expr:
		check_ternary(walk.file, value.x, value.cond, value.y)
	case ^ast.Ternary_When_Expr:
		check_ternary(walk.file, value.x, value.cond, value.y)
	case ^ast.Call_Expr:
		check_load(walk, value)
	}
}
