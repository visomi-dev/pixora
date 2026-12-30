package main

import "core:fmt"
import "core:odin/ast"
import "core:odin/tokenizer"
import "core:strings"
import "core:slice"

Private_Proc :: struct {
	file: ^Source_File,
	key: Package_Name,
	decl: ^ast.Value_Decl,
	pos: tokenizer.Pos,
	file_only: bool,
}

Reference :: struct {
	file: ^Source_File,
	pos: tokenizer.Pos,
}

Local_Binding :: struct {
	start: int,
	end: int,
	value: ^ast.Expr,
}

Visibility :: enum {
	Public,
	Package,
	File,
}

check_declaration :: proc(walk: ^Walk, decl: ^ast.Value_Decl) {
	local := local_scope(walk)
	visibility := declaration_visibility(walk, decl)

	for name, index in decl.names {
		style: Name_Style = .Snake if decl.is_mutable else .Screaming
		expr := decl.values[index] if index < len(decl.values) else nil

		if !decl.is_mutable {
			style = declaration_style(walk, expr)
		}

		check_ident(walk.file, name, style, "declaration")

		if local != nil {
			value := nil if decl.is_mutable else expr

			bind_name(walk.file, name, decl.end.offset, local.end.offset, value)

			continue
		}

		if visibility == .Public {
			check_public_doc(walk.file, decl, name.pos)
		} else if !decl.is_mutable && style == .Snake && !has_attribute(decl.attributes[:], "export") {
			append(
				&walk.workspace.procedures,
				Private_Proc{walk.file, package_key(walk.file, ident_name(name)), decl, name.pos, visibility == .File},
			)
		}
	}
}

is_proc_value :: proc(expr: ^ast.Expr) -> bool {
	if expr == nil {
		return false
	}

	#partial switch _ in expr.derived {
	case ^ast.Proc_Lit, ^ast.Proc_Group:
		return true
	}

	return false
}

declaration_visibility :: proc(walk: ^Walk, decl: ^ast.Value_Decl) -> Visibility {
	if attribute := find_attribute(decl.attributes[:], "private"); attribute != nil {
		if value, ok := attribute.derived.(^ast.Field_Value); ok {
			if literal, is_literal := value.value.derived.(^ast.Basic_Lit);
			   is_literal && literal_path(literal.tok) == "file" {
				return .File
			}
		}

		return .Package
	}

	for token in walk.file.tree.tags {
		parts := strings.fields(strings.trim_prefix(token.text, "#+"))

		if len(parts) > 0 && parts[0] == "private" {
			return .File if len(parts) > 1 && parts[1] == "file" else .Package
		}
	}

	return .Public
}

find_attribute :: proc(attributes: []^ast.Attribute, name: string) -> ^ast.Expr {
	for attribute in attributes {
		for item in attribute.elems {
			key := item

			if field, ok := item.derived.(^ast.Field_Value); ok {
				key = field.field
			}

			if ident_name(key) == name {
				return item
			}
		}
	}

	return nil
}

has_attribute :: proc(attributes: []^ast.Attribute, name: string) -> bool {
	return find_attribute(attributes, name) != nil
}

check_public_doc :: proc(file: ^Source_File, decl: ^ast.Value_Decl, pos: tokenizer.Pos) {
	if !strings.has_prefix(file.tree.fullpath, "libs/odin/") || has_attribute(decl.attributes[:], "test") {
		return
	}

	start := decl.pos.line

	for attribute in decl.attributes {
		start = min(start, attribute.pos.line)
	}

	for group in file.tree.comments {
		if group.end.line == start - 1 && group_has_doc(file, group) {
			return
		}
	}

	if decl.docs != nil && group_has_doc(file, decl.docs) {
		return
	}

	report(file, pos, .Public_Doc, "Document the public declaration with an attached comment.")
}

group_has_doc :: proc(file: ^Source_File, group: ^ast.Comment_Group) -> bool {
	line := file.lines[group.pos.line - 1].text
	prefix := line[:min(group.pos.column - 1, len(line))]

	if strings.trim_space(prefix) != "" {
		return false
	}

	for token in group.list {
		body := strings.trim_space(strings.trim_suffix(token.text[2:], "*/"))

		if body != "" && !strings.has_prefix(body, SUPPRESSION_PREFIX) {
			return true
		}
	}

	return false
}

local_scope :: proc(walk: ^Walk) -> ^ast.Node {
	scope: ^ast.Node

	#reverse for frame in walk.stack {
		#partial switch _ in frame.node.derived {
		case ^ast.Proc_Lit:
			return scope
		case ^ast.Block_Stmt,
		     ^ast.Case_Clause,
		     ^ast.If_Stmt,
		     ^ast.When_Stmt,
		     ^ast.For_Stmt,
		     ^ast.Range_Stmt,
		     ^ast.Switch_Stmt,
		     ^ast.Type_Switch_Stmt:
			if scope == nil {
				scope = frame.node
			}
		}
	}

	return nil
}

bind_name :: proc(file: ^Source_File, expr: ^ast.Expr, start, end: int, value: ^ast.Expr = nil) {
	name := ident_name(expr)

	if name == "" || name == "_" { return }

	bindings := file.bindings[name]

	append(&bindings, Local_Binding{start, end, value})
	file.bindings[name] = bindings
}

record_parameter :: proc(walk: ^Walk, name: ^ast.Expr) {
	// Only the outer signature of a procedure literal introduces names into its body.
	if len(walk.stack) < 3 {
		return
	}

	stack := walk.stack[:len(walk.stack) - 1]

	if len(stack) < 2 { return }

	procedure, is_signature := stack[len(stack) - 1].node.derived.(^ast.Proc_Type)
	literal, is_literal := stack[len(stack) - 2].node.derived.(^ast.Proc_Lit)

	if is_signature && is_literal && literal.type == procedure {
		bind_name(walk.file, name, literal.pos.offset, literal.end.offset)
	}
}

check_range_names :: proc(walk: ^Walk, loop: ^ast.Range_Stmt) {
	for value in loop.vals {
		check_ident(walk.file, value, .Snake, "range variable")
		bind_name(walk.file, value, loop.body.pos.offset, loop.body.end.offset)
	}
}

check_type_switch_name :: proc(walk: ^Walk, node: ^ast.Type_Switch_Stmt) {
	if assign, ok := node.tag.derived.(^ast.Assign_Stmt); ok {
		for name in assign.lhs {
			check_ident(walk.file, name, .Snake, "type-switch variable")
			bind_name(walk.file, name, node.body.pos.offset, node.body.end.offset)
		}
	}
}

record_reference :: proc(walk: ^Walk, ident: ^ast.Ident, parent: ^ast.Node) {
	if parent == nil || !is_reference(ident, parent) { return }

	key := package_key(walk.file, ident.name)
	references := walk.workspace.references[key]

	append(&references, Reference{walk.file, ident.pos})
	walk.workspace.references[key] = references
}

is_reference :: proc(ident: ^ast.Ident, parent: ^ast.Node) -> bool {
	expr := &ident.node

	#partial switch node in parent.derived {
	case ^ast.Value_Decl:
		return !slice.contains(node.names, expr)
	case ^ast.Field:
		return !slice.contains(node.names, expr)
	case ^ast.Bit_Field_Field:
		return expr != node.name
	case ^ast.Selector_Expr:
		return ident != node.field
	case ^ast.Implicit_Selector_Expr, ^ast.Enum_Type, ^ast.Branch_Stmt, ^ast.Poly_Type, ^ast.Attribute:
		return false
	case ^ast.Field_Value:
		return expr != node.field
	case ^ast.Assign_Stmt:
		return !slice.contains(node.lhs, expr) || node.op.kind != .In
	case ^ast.Range_Stmt:
		return !slice.contains(node.vals, expr) && expr != node.label
	case ^ast.If_Stmt, ^ast.For_Stmt, ^ast.Block_Stmt, ^ast.Switch_Stmt, ^ast.Type_Switch_Stmt:
		return !is_statement_label(ident, parent)
	}

	return true
}

check_private_proc :: proc(workspace: ^Workspace, entry: Private_Proc) {
	for ref in workspace.references[entry.key] {
		if entry.file_only && ref.file != entry.file {
			continue
		}

		if ref.file == entry.file && ref.pos.offset >= entry.decl.pos.offset && ref.pos.offset < entry.decl.end.offset {
			continue
		}

		if !locally_bound(ref, entry.key.name) && !other_file_binding(workspace, entry, ref.file) {
			return
		}
	}

	message := fmt.tprintf("Private procedure %q is never used in its package.", entry.key.name)

	report(entry.file, entry.pos, .Unused_Private_Proc, message)
}

locally_bound :: proc(ref: Reference, name: string) -> bool {
	_, found := local_binding(ref.file, name, ref.pos.offset)

	return found
}

local_binding :: proc(file: ^Source_File, name: string, offset: int) -> (Local_Binding, bool) {
	#reverse for binding in file.bindings[name] {
		if offset >= binding.start && offset < binding.end {
			return binding, true
		}
	}

	return {}, false
}

other_file_binding :: proc(workspace: ^Workspace, entry: Private_Proc, file: ^Source_File) -> bool {
	if file == entry.file {
		return false
	}

	for other in workspace.procedures {
		if other.file == file && other.file_only && other.key == entry.key {
			return true
		}
	}

	return false
}

is_statement_label :: proc(ident: ^ast.Ident, parent: ^ast.Node) -> bool {
	#partial switch node in parent.derived {
	case ^ast.If_Stmt:
		return &ident.node == node.label
	case ^ast.For_Stmt:
		return &ident.node == node.label
	case ^ast.Block_Stmt:
		return &ident.node == node.label
	case ^ast.Switch_Stmt:
		return &ident.node == node.label
	case ^ast.Type_Switch_Stmt:
		return &ident.node == node.label
	}

	return false
}
