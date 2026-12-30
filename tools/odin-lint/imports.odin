package main

import "core:odin/ast"
import "core:odin/tokenizer"
import "core:path/filepath"
import "core:strconv"
import "core:strings"

Import_Here :: struct {
	scope: ^ast.Node,
	path: string,
	rank: int,
	end: int,
}

literal_path :: proc(token: tokenizer.Token) -> string {
	text, _, err := strconv.unquote_string(token.text)

	return text if err == nil else token.text
}

check_import :: proc(walk: ^Walk, node: ^ast.Import_Decl) {
	path := literal_path(node.relpath)

	check_boundary(walk, path, node.relpath.pos, true)

	if node.name.text != "" {
		check_name(walk.file, node.name.pos, node.name.text, .Snake, "import alias")
	}

	scope := peek(walk)
	rank := import_rank(path)
	last: ^Import_Here

	for &previous in walk.file.imports {
		if previous.scope == scope {
			check_duplicate_import(walk.file, node, path, previous.path)
			last = &previous
		}
	}

	if last != nil {
		check_import_gap(walk.file, node, rank, last^)
	}

	append(&walk.file.imports, Import_Here{scope, path, rank, node.end.line})
}

import_rank :: proc(path: string) -> int {
	collection, separator, _ := strings.partition(path, ":")

	if separator == "" {
		return 2
	}

	return 0 if collection == "core" || collection == "base" || collection == "vendor" else 1
}

check_duplicate_import :: proc(file: ^Source_File, node: ^ast.Import_Decl, path, previous: string) {
	if path == previous {
		report(file, node.pos, .Import_No_Duplicates, "Import each package once in this block.")
	}
}

check_import_gap :: proc(file: ^Source_File, node: ^ast.Import_Decl, rank: int, previous: Import_Here) {
	if rank < previous.rank {
		report(file, node.pos, .Import_Order, "Order imports as core/base/vendor, collections, then relative.")
	} else if rank > previous.rank && !has_blank_line(file, previous.end, node.pos.line) {
		report(file, node.pos, .Import_Order, "Put a blank line between import groups.")
	} else if rank == previous.rank && has_blank_line(file, previous.end, node.pos.line) {
		report(file, node.pos, .Import_Order, "Keep imports in the same group together.")
	}
}

check_foreign_import :: proc(walk: ^Walk, node: ^ast.Foreign_Import_Decl) {
	for expr in node.fullpaths {
		if literal, ok := expr.derived.(^ast.Basic_Lit); ok {
			check_boundary(walk, literal_path(literal.tok), literal.pos, true)
		}
	}
}

check_load :: proc(walk: ^Walk, node: ^ast.Call_Expr) {
	directive, ok := node.expr.derived.(^ast.Basic_Directive)

	if !ok || directive.name != "load" || len(node.args) == 0 {
		return
	}

	path, known := load_path(walk, node.args[0], 0)

	if known {
		check_boundary(walk, path, node.args[0].pos, false)
	} else if strings.has_prefix(walk.file.tree.fullpath, "libs/odin/") {
		report(walk.file, node.args[0].pos, .Boundaries, "Use a statically resolvable path for #load in libs/odin.")
	}
}

load_path :: proc(walk: ^Walk, expr: ^ast.Expr, depth: int) -> (string, bool) {
	if expr == nil || depth >= 32 {
		return "", false
	}

	#partial switch node in ast.unparen_expr(expr).derived {
	case ^ast.Basic_Lit:
		return literal_path(node.tok), node.tok.kind == .String
	case ^ast.Ident:
		if binding, ok := local_binding(walk.file, node.name, node.pos.offset); ok {
			return load_path(walk, binding.value, depth + 1)
		}

		if value, ok := walk.workspace.declarations[package_key(walk.file, node.name)]; ok {
			return load_path(walk, value, depth + 1)
		}
	case ^ast.Field_Value:
		return load_path(walk, node.value, depth + 1)
	case ^ast.Binary_Expr:
		if node.op.kind == .Add {
			left, left_known := load_path(walk, node.left, depth + 1)
			right, right_known := load_path(walk, node.right, depth + 1)

			return strings.concatenate({left, right}) or_else "", left_known && right_known
		}
	}

	return "", false
}

check_boundary :: proc(walk: ^Walk, request: string, pos: tokenizer.Pos, is_import: bool) {
	source := walk.file.tree.fullpath
	dest := resolve_request(walk, request)
	real_dest := "" if dest == "" else workspace_path(dest)

	if test_support_import(walk.file, pos, dest, real_dest, is_import) { return }

	collection, _, raw_path := strings.partition(request, ":")
	vendor_path := filepath.clean(raw_path) or_else raw_path

	if is_import && platform_import_denied(walk.file, pos, collection, vendor_path) { return }

	if strings.has_prefix(source, "libs/odin/") {
		check_library_boundary(walk.file, pos, collection, dest, real_dest)
	}

	if is_import && strings.has_prefix(source, "libs/odin/src/") && (platform_path(dest) || platform_path(real_dest)) {
		report(walk.file, pos, .Boundaries, "Keep libs/odin/src independent of platform packages.")
	}

	if is_import && app_src_file(source) && (desktop_package(dest) || desktop_package(real_dest)) {
		report(walk.file, pos, .Boundaries, "An app's src package cannot import a desktop package.")
	}
}

test_support_import :: proc(file: ^Source_File, pos: tokenizer.Pos, dest, real_dest: string, is_import: bool) -> bool {
	root := "libs/odin/test_support"

	if !is_import || !(package_path(dest, root) || package_path(real_dest, root)) { return false }

	if !strings.has_suffix(file.tree.fullpath, "_test.odin") {
		report(file, pos, .Boundaries, "Import Odin test support only from test files.")
	}

	return true
}

check_library_boundary :: proc(file: ^Source_File, pos: tokenizer.Pos, collection, dest, real_dest: string) {
	if strings.has_prefix(dest, "apps/") || strings.has_prefix(real_dest, "apps/") {
		report(file, pos, .Boundaries, "Keep libs/odin independent of app packages and assets.")
	}

	switch collection {
	case "", "core", "base", "vendor", "system":
	case:
		if dest == "" {
			report(file, pos, .Boundaries, "Register this collection's workspace path so the linter can verify it.")
		}
	}
}

resolve_request :: proc(walk: ^Walk, request: string) -> string {
	normalized, _ := strings.replace_all(request, "\\", "/")
	collection, separator, path := strings.partition(normalized, ":")

	if separator != "" && !filepath.is_abs(normalized) {
		if root, ok := walk.workspace.collections[collection]; ok {
			return filepath.join({root, path}) or_else ""
		}

		return ""
	}

	if filepath.is_abs(normalized) {
		return workspace_path(normalized)
	}

	return filepath.join({filepath.dir(walk.file.tree.fullpath), normalized}) or_else ""
}

platform_import_denied :: proc(file: ^Source_File, pos: tokenizer.Pos, collection, vendor_path: string) -> bool {
	source := file.tree.fullpath

	if collection == "vendor" &&
	   (package_path(vendor_path, "sdl3") || package_path(vendor_path, "OpenGL")) &&
	   !desktop_package(filepath.dir(source)) {
		report(file, pos, .Boundaries, "Import SDL3 and OpenGL only from a platform desktop package.")

		return true
	}

	if strings.has_prefix(source, "libs/odin/src/") && !core_collection(collection, vendor_path) {
		report(file, pos, .Boundaries, "Use only core, base and vendor:stb in libs/odin/src.")

		return true
	}

	return false
}

core_collection :: proc(collection, vendor_path: string) -> bool {
	switch collection {
	case "", "core", "base", "pixora":
		return true
	case "vendor":
		return vendor_path == "stb" || strings.has_prefix(vendor_path, "stb/")
	}

	return false
}

platform_path :: proc(path: string) -> bool {
	return desktop_package(path) || package_path(path, "libs/odin/web")
}

desktop_package :: proc(path: string) -> bool {
	return package_path(path, "libs/odin/desktop") || app_package(path, "desktop")
}

package_path :: proc(path, root: string) -> bool {
	return path == root || (len(path) > len(root) && strings.has_prefix(path, root) && path[len(root)] == '/')
}

app_src_file :: proc(path: string) -> bool {
	return app_package(path, "src")
}

app_package :: proc(path, name: string) -> bool {
	parts := strings.split(path, "/")

	return len(parts) >= 4 && parts[0] == "apps" && parts[3] == name
}
