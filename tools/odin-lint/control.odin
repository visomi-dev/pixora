package main

import "core:fmt"
import "core:odin/ast"
import "core:odin/tokenizer"

MAX_PARAMS :: 5
MAX_DEPTH :: 3
MAX_COMPLEXITY :: 15

check_params :: proc(file: ^Source_File, node: ^ast.Proc_Type) {
	if node.params == nil {
		return
	}

	count := 0

	for field in node.params.list {
		count += max(1, len(field.names))
	}

	if count > MAX_PARAMS {
		report(file, node.pos, .Max_Params, fmt.tprintf("Procedure has %d parameters. Maximum is %d.", count, MAX_PARAMS))
	}
}

update_metrics :: proc(walk: ^Walk, frame: ^Frame, parent: ^ast.Node) {
	if procedure, ok := frame.node.derived.(^ast.Proc_Lit); ok {
		frame.metric = new(Proc_Metric)
		frame.metric^ = {procedure, 1}
		frame.depth = 0

		if is_callback(walk) {
			frame.callbacks += 1

			if frame.callbacks > 3 && !is_test_file(walk.file) {
				report(walk.file, frame.node.pos, .Max_Nested_Callbacks, "Nest at most 3 callback literals.")
			}
		}
	}

	if frame.metric != nil {
		frame.metric.complexity += decision_count(frame.node)
	}

	if !increases_depth(frame.node, parent) { return }

	frame.depth += 1

	if frame.depth <= MAX_DEPTH { return }

	message := fmt.tprintf("Control flow is nested %d levels deep. Maximum is %d.", frame.depth, MAX_DEPTH)

	report(walk.file, frame.node.pos, .Max_Depth, message)
}

decision_count :: proc(node: ^ast.Node) -> int {
	#partial switch value in node.derived {
	case ^ast.If_Stmt,
	     ^ast.When_Stmt,
	     ^ast.For_Stmt,
	     ^ast.Range_Stmt,
	     ^ast.Ternary_If_Expr,
	     ^ast.Ternary_When_Expr,
	     ^ast.Or_Else_Expr,
	     ^ast.Or_Return_Expr,
	     ^ast.Or_Branch_Expr:
		return 1
	case ^ast.Case_Clause:
		return int(len(value.list) > 0)
	case ^ast.Binary_Expr:
		return int(is_logical(value.op.kind))
	case ^ast.Assign_Stmt:
		return int(value.op.kind == .Cmp_And_Eq || value.op.kind == .Cmp_Or_Eq)
	}

	return 0
}

check_complexity :: proc(file: ^Source_File, metric: ^Proc_Metric) {
	if metric.complexity <= MAX_COMPLEXITY { return }

	message := fmt.tprintf("Procedure has complexity %d. Maximum is %d.", metric.complexity, MAX_COMPLEXITY)

	report(file, metric.node.pos, .Complexity, message)
}

increases_depth :: proc(node, parent: ^ast.Node) -> bool {
	#partial switch current in node.derived {
	case ^ast.For_Stmt, ^ast.Range_Stmt, ^ast.Switch_Stmt, ^ast.Type_Switch_Stmt:
		return true
	case ^ast.If_Stmt:
		if outer, ok := parent.derived.(^ast.If_Stmt); ok {
			return outer.else_stmt != &current.node
		}

		return true
	case ^ast.When_Stmt:
		if outer, ok := parent.derived.(^ast.When_Stmt); ok {
			return outer.else_stmt != &current.node
		}

		return true
	}

	return false
}

is_callback :: proc(walk: ^Walk) -> bool {
	#reverse for frame in walk.stack {
		#partial switch _ in frame.node.derived {
		case ^ast.Paren_Expr, ^ast.Field_Value:
			continue
		case ^ast.Call_Expr:
			return true
		}

		break
	}

	return false
}

check_if :: proc(file: ^Source_File, node: ^ast.If_Stmt) {
	if node.else_stmt == nil {
		return
	}

	check_else(file, node.body, node.else_stmt, node.else_pos, false)

	if _, is_else_if := node.else_stmt.derived.(^ast.If_Stmt); !is_else_if && is_negated(node.cond) {
		report(file, node.cond.pos, .No_Negated_Condition, "Put the positive condition first when both branches exist.")
	}
}

check_when :: proc(file: ^Source_File, node: ^ast.When_Stmt) {
	if node.else_stmt == nil {
		return
	}

	check_else(file, node.body, node.else_stmt, node.else_stmt.pos, true)

	if _, is_else_when := node.else_stmt.derived.(^ast.When_Stmt); !is_else_when && is_negated(node.cond) {
		report(file, node.cond.pos, .No_Negated_Condition, "Put the positive condition first when both branches exist.")
	}
}

check_else :: proc(file: ^Source_File, body, alternate: ^ast.Stmt, pos: tokenizer.Pos, compile_time: bool) {
	if always_returns(body) {
		report(file, pos, .No_Else_Return, "Remove else after a branch that always returns.")
	}

	block, ok := alternate.derived.(^ast.Block_Stmt)

	if !ok || len(block.stmts) != 1 { return }

	nested := block.stmts[0]
	_, is_if := nested.derived.(^ast.If_Stmt)
	_, is_when := nested.derived.(^ast.When_Stmt)

	if is_if && !compile_time || is_when && compile_time {
		report(file, nested.pos, .No_Lonely_If, "Combine an else block with its single nested conditional.")
	}
}

always_returns :: proc(stmt: ^ast.Stmt) -> bool {
	if stmt == nil {
		return false
	}

	#partial switch node in stmt.derived {
	case ^ast.Return_Stmt:
		return true
	case ^ast.Block_Stmt:
		return len(node.stmts) > 0 && always_returns(node.stmts[len(node.stmts) - 1])
	case ^ast.If_Stmt:
		return always_returns(node.body) && always_returns(node.else_stmt)
	case ^ast.When_Stmt:
		return always_returns(node.body) && always_returns(node.else_stmt)
	}

	return false
}

check_proc_body :: proc(file: ^Source_File, node: ^ast.Proc_Lit) {
	if node.body == nil || node.type.results != nil && len(node.type.results.list) > 0 {
		return
	}

	check_tail_return(file, node.body)

	if block, ok := node.body.derived.(^ast.Block_Stmt); ok && len(block.stmts) > 0 {
		check_tail_if(file, block.stmts[len(block.stmts) - 1])
	}
}

check_tail_if :: proc(file: ^Source_File, stmt: ^ast.Stmt) {
	if conditional, ok := stmt.derived.(^ast.If_Stmt); ok && conditional.else_stmt == nil {
		if block, is_block := conditional.body.derived.(^ast.Block_Stmt); is_block && len(block.stmts) > 1 {
			report(file, conditional.pos, .Prefer_Early_Return, "Use a guard return before the rest of the procedure.")
		}
	}
}

check_tail_return :: proc(file: ^Source_File, stmt: ^ast.Stmt) {
	if stmt == nil {
		return
	}

	#partial switch node in stmt.derived {
	case ^ast.Return_Stmt:
		if len(node.results) == 0 {
			report(file, node.pos, .No_Useless_Return, "Remove this redundant return at the end of the procedure.")
		}
	case ^ast.Block_Stmt:
		check_last_return(file, node.stmts)
	case ^ast.If_Stmt:
		check_tail_return(file, node.body)
		check_tail_return(file, node.else_stmt)
	case ^ast.When_Stmt:
		check_tail_return(file, node.body)
		check_tail_return(file, node.else_stmt)
	case ^ast.Switch_Stmt:
		check_switch_returns(file, node.body)
	case ^ast.Type_Switch_Stmt:
		check_switch_returns(file, node.body)
	case ^ast.Case_Clause:
		check_last_return(file, node.body)
	}
}

check_last_return :: proc(file: ^Source_File, stmts: []^ast.Stmt) {
	if len(stmts) > 0 {
		check_tail_return(file, stmts[len(stmts) - 1])
	}
}

check_switch_returns :: proc(file: ^Source_File, body: ^ast.Stmt) {
	if block, ok := body.derived.(^ast.Block_Stmt); ok {
		for clause in block.stmts {
			check_tail_return(file, clause)
		}
	}
}

check_ternary :: proc(file: ^Source_File, yes, condition, no: ^ast.Expr) {
	branches := [?]^ast.Expr{yes, condition, no}

	for expr in branches {
		#partial switch _ in ast.unparen_expr(expr).derived {
		case ^ast.Ternary_If_Expr, ^ast.Ternary_When_Expr:
			report(file, expr.pos, .No_Nested_Ternary, "Use an if or when statement for nested choices.")
		}
	}

	if is_negated(condition) {
		report(file, condition.pos, .No_Negated_Condition, "Put the positive condition first in a ternary.")
	}
}

is_negated :: proc(expr: ^ast.Expr, group: tokenizer.Token_Kind = .Invalid) -> bool {
	#partial switch node in ast.unparen_expr(expr).derived {
	case ^ast.Unary_Expr:
		return node.op.kind == .Not
	case ^ast.Binary_Expr:
		if group == .Invalid && is_logical(node.op.kind) || node.op.kind == group {
			return is_negated(node.left, node.op.kind) && is_negated(node.right, node.op.kind)
		}

		return node.op.kind == .Not_Eq
	}

	return false
}

is_logical :: proc(kind: tokenizer.Token_Kind) -> bool {
	return kind == .Cmp_And || kind == .Cmp_Or
}

check_logical_nesting :: proc(walk: ^Walk, node: ^ast.Binary_Expr) {
	if !is_logical(node.op.kind) {
		return
	}

	#reverse for frame in walk.stack {
		#partial switch value in frame.node.derived {
		case ^ast.Paren_Expr:
			continue
		case ^ast.Unary_Expr:
			if value.op.kind == .Not {
				continue
			}
		case ^ast.Binary_Expr:
			if is_logical(value.op.kind) {
				return
			}
		}

		break
	}

	if logical_depth(&node.node, .Invalid) > 2 {
		report(walk.file, node.pos, .Max_Logical_Nesting, "Nest at most 2 groups of mixed logical operators.")
	}
}

logical_depth :: proc(expr: ^ast.Expr, parent: tokenizer.Token_Kind) -> int {
	#partial switch node in ast.unparen_expr(expr).derived {
	case ^ast.Unary_Expr:
		if node.op.kind == .Not {
			return logical_depth(node.expr, parent)
		}
	case ^ast.Binary_Expr:
		if is_logical(node.op.kind) {
			return(
				int(node.op.kind != parent) +
				max(logical_depth(node.left, node.op.kind), logical_depth(node.right, node.op.kind)) \
			)
		}
	}

	return 0
}
