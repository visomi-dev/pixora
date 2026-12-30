package main

import "core:fmt"
import "core:mem/virtual"
import "core:strings"
import "core:testing"

Rule_Case :: struct {
	rule: Rule,
	pass, fail: string,
	pass_path: string,
	fail_path: string,
}

@(private)
expect_rule :: proc(t: ^testing.T, example: Rule_Case) {
	arena: virtual.Arena

	if !testing.expect_value(t, virtual.arena_init_growing(&arena), nil) { return }

	defer virtual.arena_destroy(&arena)

	context.allocator = virtual.arena_allocator(&arena)
	sources := [?]string{example.pass, example.fail}
	paths := [?]string{example.pass_path, example.fail_path}

	for source, index in sources {
		workspace := Workspace{}

		workspace.collections["games"] = "apps/native"
		workspace.collections["pixora"] = "libs/odin"
		path := "sample.odin" if paths[index] == "" else paths[index]

		if !testing.expect(t, add_source(&workspace, path, source), source) { continue }

		lint_workspace(&workspace)
		findings := workspace.files[0].findings

		if index == 0 {
			testing.expectf(t, len(findings) == 0, "%s passing snippet: %v", rule_names[example.rule], findings)
		} else {
			count := 0

			for finding in findings {
				count += int(finding.rule == example.rule)
			}

			testing.expectf(t, count == 1, "%s failing snippet: %v", rule_names[example.rule], findings)
		}
	}
}

@(test)
checks_line_limits :: proc(t: ^testing.T) {
	prefix := "package example\n"
	long := strings.repeat("x", 122, context.temp_allocator)
	code := strings.repeat("BASE :: 1\n", 499, context.temp_allocator)
	comments := strings.repeat("\n// Comment.\n/* Comment\ncontinues. */\n", 510, context.temp_allocator)

	expect_rule(
		t,
		{
			rule = .Max_Len,
			pass = fmt.tprintf("%s// https://site.invalid/%s\nTEXT :: \"%s\"\n", prefix, long, long),
			fail = fmt.tprintf("%s\t// %s\n", prefix, long[:116]),
		},
	)
	expect_rule(
		t,
		{
			rule = .Max_Lines,
			pass = fmt.tprintf("%s%s%s", prefix, comments, code),
			fail = fmt.tprintf("%s%sONE_MORE :: 1\n", prefix, code),
		},
	)
	testing.expect_value(t, line_width("a\tç"), 3)
}

@(test)
checks_procedure_limits :: proc(t: ^testing.T) {
	expect_rule(
		t,
		{
			rule = .Max_Params,
			pass = "package example\nrun :: proc(a, b, c, d, e: int) {}\n",
			fail = "package example\nrun :: proc(a, b, c, d, e, f: int) {}\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .Max_Depth,
			pass = "package example\nrun :: proc() {if a {for b {when c {f()}}}}\n",
			fail = "package example\nrun :: proc() {if a {for b {when c {if d {f()}}}}}\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .Complexity,
			pass = "package example\nrun :: proc() {x := a && b && c && d && e && f && g && h && i && j && k && l && m && n && o}\n",
			fail = "package example\nrun :: proc() {x := a && b && c && d && e && f && g && h && i && j && k && l && m && n && o && p}\n",
		},
	)
}

@(test)
checks_conditionals :: proc(t: ^testing.T) {
	expect_rule(
		t,
		{
			rule = .No_Else_Return,
			pass = "package example\nrun :: proc() -> int {if ready {return 1}\n\nreturn 0}\n",
			fail = "package example\nrun :: proc() -> int {if ready {return 1} else if other {return 2}}\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .No_Lonely_If,
			pass = "package example\nrun :: proc() {if ready {f()} else if other {g()}}\n",
			fail = "package example\nrun :: proc() {if ready {f()} else {if other {g()}}}\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .No_Nested_Ternary,
			pass = "package example\nVALUE :: 1 if ready else 2\n",
			fail = "package example\nVALUE :: 1 if ready else (2 when other else 3)\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .No_Negated_Condition,
			pass = "package example\nrun :: proc() {if !ready {f()} else if other {g()}}\n",
			fail = "package example\nrun :: proc() {if !ready && x != y {f()} else {g()}}\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .No_Useless_Return,
			pass = "package example\nrun :: proc() {for ready {return}}\n",
			fail = "package example\nrun :: proc() {if ready {return}}\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .Prefer_Early_Return,
			pass = "package example\nrun :: proc() {if !ready {return}\n\nf()\ng()}\n",
			fail = "package example\nrun :: proc() {if ready {f()\ng()}}\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .Max_Logical_Nesting,
			pass = "package example\nFLAG :: a || (b && c && d)\n",
			fail = "package example\nFLAG :: a || !(b && (c || d))\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .Max_Nested_Callbacks,
			pass = "package example\nrun :: proc() {f(proc() {f(proc() {f(proc() {})})})}\n",
			fail = "package example\nrun :: proc() {f(proc() {f(proc() {f(proc() {f(proc() {})})})})}\n",
		},
	)
}

@(test)
checks_names_and_imports :: proc(t: ^testing.T) {
	expect_rule(
		t,
		{
			rule = .Naming,
			pass = `package example
My_Type :: struct {my_field: int}
Color :: enum {Warm_Red}
LIMIT :: 5
Alias :: My_Type
Callback :: proc(int)

run :: proc(my_param: int) {}
`,
			fail = "package example\nFruit :: enum {warmRed}\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .No_Generic_Folder,
			pass = "package example\n",
			pass_path = "physics/forces.odin",
			fail = "package example\n",
			fail_path = "physics/objects/forces.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .No_Generic_File,
			pass = "package example\n",
			pass_path = "physics/forces.odin",
			fail = "package example\n",
			fail_path = "physics/helpers.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .Import_Order,
			pass = "package example\nimport \"core:math\"\n\nimport \"game:flight\"\n\nimport \"../physics\"\n",
			fail = "package example\nimport \"core:math\"\nimport \"game:flight\"\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .Import_No_Duplicates,
			pass = "package example\nimport \"core:math\"\nimport \"core:fmt\"\n",
			fail = "package example\nimport m \"core:math\"\nimport \"core:math\"\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .Public_Doc,
			pass = "package example\n// Counts completed trips.\n@(deprecated)\nTRIPS :: 5\n",
			pass_path = "libs/odin/src/sample.odin",
			fail = "package example\nTRIPS :: 5\n",
			fail_path = "libs/odin/src/sample.odin",
		},
	)
}

@(test)
checks_boundaries :: proc(t: ^testing.T) {
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\nimport \"vendor:sdl3\"\n",
			pass_path = "apps/native/game/desktop/sample.odin",
			fail = "package example\nimport gl \"vendor:OpenGL\"\n",
			fail_path = "apps/native/game/src/sample.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\nimport \"../assets\"\n",
			pass_path = "apps/native/game/src/sample.odin",
			fail = "package example\nimport \"../nested/../desktop\"\n",
			fail_path = "apps/native/game/src/sample.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\n@(private)\nDATA :: #load(\"../fixtures/datum.txt\")\n",
			pass_path = "libs/odin/src/sample.odin",
			fail = "package example\n@(private)\nDATA :: #load(\"../../../apps/native/game/data.txt\")\n",
			fail_path = "libs/odin/src/sample.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\nimport \"core:math\"\n",
			pass_path = "libs/odin/src/sample.odin",
			fail = "package example\nimport \"games:game/src\"\n",
			fail_path = "libs/odin/src/sample.odin",
		},
	)
}

@(test)
checks_test_support_imports :: proc(t: ^testing.T) {
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\nimport \"../test_support\"\n",
			pass_path = "libs/odin/src/sample_test.odin",
			fail = "package example\nimport \"../test_support\"\n",
			fail_path = "libs/odin/src/sample.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\nimport \"pixora:test_support\"\n",
			pass_path = "apps/native/game/src/sample_test.odin",
			fail = "package example\nimport \"pixora:test_support\"\n",
			fail_path = "apps/native/game/src/sample.odin",
		},
	)
}

@(test)
checks_platform_package_boundaries :: proc(t: ^testing.T) {
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\nimport gl \"vendor:OpenGL\"\n",
			pass_path = "libs/odin/desktop/sample.odin",
			fail = "package example\nimport gl \"vendor:OpenGL\"\n",
			fail_path = "libs/odin/web/sample.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\nimport ttf \"vendor:sdl3/ttf\"\n",
			pass_path = "libs/odin/desktop/sample.odin",
			fail = "package example\nimport ttf \"vendor:sdl3/ttf\"\n",
			fail_path = "libs/odin/web/sample.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\nimport \"vendor:stb/image\"\n",
			pass_path = "libs/odin/src/sample.odin",
			fail = "package example\nimport \"vendor:sdl3\"\n",
			fail_path = "libs/odin/src/sample.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\nimport \"pixora:src\"\n",
			pass_path = "libs/odin/desktop/sample.odin",
			fail = "package example\nimport \"../web\"\n",
			fail_path = "libs/odin/src/sample.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "package example\nimport \"pixora:desktop\"\n",
			pass_path = "apps/native/game/desktop/sample.odin",
			fail = "package example\nimport \"pixora:desktop\"\n",
			fail_path = "apps/native/game/src/sample.odin",
		},
	)
}

@(test)
checks_private_procedures :: proc(t: ^testing.T) {
	expect_rule(
		t,
		{
			rule = .Unused_Private_Proc,
			pass = "package example\n@(private)\nwork :: proc() {}\n\nrun :: proc() {work()}\n",
			fail = "package example\n@(private)\nwork :: proc() {work()}\n\nrun :: proc(work: proc()) {work()}\n",
		},
	)

	arena: virtual.Arena

	if !testing.expect_value(t, virtual.arena_init_growing(&arena), nil) { return }

	defer virtual.arena_destroy(&arena)

	context.allocator = virtual.arena_allocator(&arena)
	workspace := Workspace{}

	testing.expect(t, add_source(&workspace, "a/job.odin", "package job\n@(private)\nwork :: proc() {}\n"))
	testing.expect(t, add_source(&workspace, "a/run.odin", "package job\nrun :: proc() {work()}\n"))
	testing.expect(t, add_source(&workspace, "b/job.odin", "package job\n@(private)\nwork :: proc() {}\n"))
	lint_workspace(&workspace)
	testing.expect_value(t, len(workspace.files[0].findings), 0)
	testing.expect_value(t, len(workspace.files[1].findings), 0)

	if testing.expect_value(t, len(workspace.files[2].findings), 1) {
		testing.expect_value(t, workspace.files[2].findings[0].rule, .Unused_Private_Proc)
	}
}

@(test)
checks_padding_and_suppressions :: proc(t: ^testing.T) {
	expect_rule(
		t,
		{
			rule = .Statement_Padding,
			pass = "package example\nrun :: proc() {scope := create_scope()\ndefer dispose(scope)\n\nuse(scope)}\n",
			fail = "package example\nrun :: proc() {scope := create_scope()\ndefer dispose(scope)\nuse(scope)}\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .Statement_Padding,
			pass = "package example\nrun :: proc() -> int {a := 1\nb := 2\n\nreturn a + b}\n",
			fail = "package example\nrun :: proc() -> int {a := 1\nreturn a}\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .Suppression,
			pass = "package example\n// odin-lint-disable-next-line naming -- Existing spelling.\nBadName :: 5\n",
			fail = "package example\n// odin-lint-disable-next-line naming -- Existing spelling.\nLIMIT :: 5\n",
		},
	)
	expect_rule(
		t,
		{
			rule = .Suppression,
			pass = "package example\nLIMIT :: 5\n",
			fail = "package example\n// odin-lint-disable-next-line naming\nBadName :: 5\n",
		},
	)
}

@(test)
counts_odin_decisions_without_charging_the_default_case :: proc(t: ^testing.T) {
	source := `package example
run :: proc() {
	switch value {
	case 1: do_work()
	case 2: do_work()
	case: do_work()
	}

	if ready {do_work()}

	for ready {
		a := read() or_else 1
		b := read() or_break
		c := read() or_continue
		d := read() or_return
		e := a if ready else b
		f := c when ready else d
		g := ready && set || ready

		g &&= set
	}

	when ready {do_work()}
`

	pass := strings.concatenate({source, "}\n"}) or_else ""
	defer delete(pass)
	fail := strings.concatenate({source, "\nif ready {do_work()}\n}\n"}) or_else ""
	defer delete(fail)

	expect_rule(t, {.Complexity, pass, fail, "", ""})
}

@(test)
checks_constant_asset_paths_and_local_aliases :: proc(t: ^testing.T) {
	expect_rule(
		t,
		{
			rule = .Boundaries,
			pass = "#+private\npackage example\nDATA :: #load(\"../fixtures/datum.txt\")\n",
			fail = "package example\n// Fixture directory.\nDIR :: \"../../../apps/\"\n\n" +
			"// Some sample bytes.\nDATA :: #load(DIR + \"test/data.txt\")\n",
			pass_path = "libs/odin/src/sample.odin",
			fail_path = "libs/odin/src/sample.odin",
		},
	)
	expect_rule(
		t,
		{
			rule = .Naming,
			pass = "package example\nrun :: proc() {Local :: struct {}\nAlias :: Local\n\nuse(Alias{})}\n",
			fail = "package example\nrun :: proc() {Local :: struct {}\nnot_a_type :: Local\n\nuse(not_a_type{})}\n",
		},
	)
}
