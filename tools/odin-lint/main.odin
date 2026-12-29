package main

import "core:fmt"
import "core:odin/ast"
import "core:odin/parser"
import "core:odin/tokenizer"
import "core:os"
import "core:path/filepath"
import "core:slice"
import "core:strings"

Rule :: enum {
	Max_Len,
	Max_Lines,
	Max_Params,
	Max_Depth,
	Complexity,
	No_Else_Return,
	No_Lonely_If,
	No_Nested_Ternary,
	No_Negated_Condition,
	No_Useless_Return,
	Naming,
	No_Generic_Folder,
	No_Generic_File,
	Import_Order,
	Import_No_Duplicates,
	Boundaries,
	Public_Doc,
	Unused_Private_Proc,
	Statement_Padding,
	Max_Logical_Nesting,
	Max_Nested_Callbacks,
	Prefer_Early_Return,
	Suppression,
}

rule_names := [Rule]string {
	.Max_Len = "max-len",
	.Max_Lines = "max-lines",
	.Max_Params = "max-params",
	.Max_Depth = "max-depth",
	.Complexity = "complexity",
	.No_Else_Return = "no-else-return",
	.No_Lonely_If = "no-lonely-if",
	.No_Nested_Ternary = "no-nested-ternary",
	.No_Negated_Condition = "no-negated-condition",
	.No_Useless_Return = "no-useless-return",
	.Naming = "naming",
	.No_Generic_Folder = "no-generic-folder",
	.No_Generic_File = "no-generic-file",
	.Import_Order = "import-order",
	.Import_No_Duplicates = "import-no-duplicates",
	.Boundaries = "boundaries",
	.Public_Doc = "public-doc",
	.Unused_Private_Proc = "unused-private-proc",
	.Statement_Padding = "statement-padding",
	.Max_Logical_Nesting = "max-logical-nesting",
	.Max_Nested_Callbacks = "max-nested-callbacks",
	.Prefer_Early_Return = "prefer-early-return",
	.Suppression = "suppression",
}

Finding :: struct {
	pos: tokenizer.Pos,
	rule: Rule,
	message: string,
}

Suppression :: struct {
	pos: tokenizer.Pos,
	rule: Rule,
	used: bool,
}

Source_Line :: struct {
	text: string,
	has_code: bool,
	has_string: bool,
}

Source_File :: struct {
	tree: ^ast.File,
	lines: []Source_Line,
	findings: [dynamic]Finding,
	suppressions: [dynamic]Suppression,
	imports: [dynamic]Import_Here,
	bindings: map[string][dynamic]Local_Binding,
}

Workspace :: struct {
	files: [dynamic]^Source_File,
	loaded: map[string]bool,
	procedures: [dynamic]Private_Proc,
	references: map[Package_Name][dynamic]Reference,
	collections: map[string]string,
	declarations: map[Package_Name]^ast.Expr,
}

Package_Name :: struct {
	directory, package_name, name: string,
}

main :: proc() {
	context.allocator = context.temp_allocator

	if len(os.args) < 2 {
		fmt.eprintln("usage: odin-lint <workspace-relative directory or file> ...")
		os.exit(1)
	}

	workspace := Workspace{}

	workspace.collections["pixora"] = "libs/odin"
	ok := true
	packages: map[string]bool

	for path in os.args[1:] {
		source := workspace_path(path)

		if source == ".." || strings.has_prefix(source, "../") || filepath.is_abs(source) {
			fmt.eprintf("%s:1:1: io: Source must be inside the workspace.\n", path)
			ok = false

			continue
		}

		ok = read_sources(&workspace, source) && ok

		if !os.is_dir(source) {
			packages[filepath.dir(source)] = true
		}
	}

	selected := len(workspace.files)

	// Explicit files use sibling declarations and references, while only the selected files report findings.
	for directory in packages {
		read_sources(&workspace, directory, true)
	}
	lint_workspace(&workspace)

	for file in workspace.files[:selected] {
		for finding in file.findings {
			print_diagnostic(finding.pos, rule_names[finding.rule], finding.message)
			ok = false
		}
	}

	if !ok {
		os.exit(1)
	}
}

workspace_path :: proc(path: string) -> string {
	root, root_err := filepath.abs(".")
	absolute, path_err := filepath.abs(path)

	if root_err == nil && path_err == nil {
		if relative, err := filepath.rel(root, absolute); err == nil {
			return relative
		}
	}

	return filepath.clean(path) or_else path
}

print_diagnostic :: proc(pos: tokenizer.Pos, rule, message: string) {
	fmt.eprintf("%s:%d:%d: %s: %s\n", pos.file, pos.line, pos.column, rule, message)
}

read_sources :: proc(workspace: ^Workspace, path: string, context_only := false) -> bool {
	if !os.is_dir(path) {
		return read_source(workspace, path, context_only)
	}

	entries, err := os.read_all_directory_by_path(path, context.allocator)

	if err != nil {
		if !context_only { fmt.eprintf("%s:1:1: io: %v\n", path, err) }

		return false
	}

	slice.sort_by(entries, proc(a, b: os.File_Info) -> bool { return a.name < b.name })
	ok := true

	for entry in entries {
		if (entry.type == .Directory && !context_only) ||
		   (entry.type == .Regular && strings.has_suffix(entry.name, ".odin")) {
			child := filepath.join({path, entry.name}) or_else panic("Could not join source path.")

			ok = read_sources(workspace, child, context_only) && ok
		}
	}

	return ok
}

read_source :: proc(workspace: ^Workspace, path: string, context_only: bool) -> bool {
	if workspace.loaded[path] { return true }

	workspace.loaded[path] = true
	data, err := os.read_entire_file(path, context.allocator)

	if err != nil {
		if !context_only { fmt.eprintf("%s:1:1: io: %v\n", path, err) }

		return false
	}

	return add_source(workspace, path, string(data), context_only)
}

add_source :: proc(workspace: ^Workspace, path, source: string, context_only := false) -> bool {
	tree := ast.new(ast.File, {}, tokenizer.Pos{})

	tree.fullpath = path
	tree.src = source
	p := parser.default_parser()

	p.err = proc(pos: tokenizer.Pos, msg: string, args: ..any) {
		print_diagnostic(pos, "syntax", fmt.tprintf(msg, ..args))
	}

	if context_only {
		p.err = proc(_: tokenizer.Pos, _: string, _: ..any) {  }
	}

	if !parser.parse_file(&p, tree) || tree.syntax_error_count > 0 {
		return false
	}

	file := new(Source_File)

	file.tree = tree
	append(&workspace.files, file)

	return true
}

lint_workspace :: proc(workspace: ^Workspace) {
	for file in workspace.files {
		index_declarations(workspace, file, file.tree.decls[:])
	}

	for file in workspace.files {
		scan_lines(file)
		check_path(file)

		if file.tree.pkg_decl != nil {
			check_name(file, file.tree.pkg_decl.pos, file.tree.pkg_name, .Snake, "package")
		}

		check_statements(file, file.tree.decls[:])
		walk_file(workspace, file)
	}

	for entry in workspace.procedures {
		check_private_proc(workspace, entry)
	}

	for file in workspace.files {
		finish_suppressions(file)
		slice.sort_by(file.findings[:], proc(a, b: Finding) -> bool {
			return(
				a.pos.line < b.pos.line ||
				a.pos.line == b.pos.line && a.pos.column < b.pos.column ||
				a.pos.line == b.pos.line && a.pos.column == b.pos.column && a.rule < b.rule \
			)
		})
	}
}

report :: proc(file: ^Source_File, pos: tokenizer.Pos, rule: Rule, message: string) {
	for &suppression in file.suppressions {
		if suppression.rule == rule && suppression.pos.line + 1 == pos.line {
			suppression.used = true

			return
		}
	}

	append(&file.findings, Finding{pos, rule, message})
}
