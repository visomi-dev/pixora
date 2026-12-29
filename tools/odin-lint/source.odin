package main

import "core:fmt"
import "core:odin/parser"
import "core:odin/tokenizer"
import "core:strings"

MAX_COLUMNS :: 120
MAX_CODE_LINES :: 500
SUPPRESSION_PREFIX :: "odin-lint-disable"

scan_lines :: proc(file: ^Source_File) {
	lines := strings.split(file.tree.src, "\n", context.allocator)

	file.lines = make([]Source_Line, len(lines))

	for line, index in lines {
		file.lines[index].text = strings.trim_suffix(line, "\r")
	}

	lexer: tokenizer.Tokenizer

	tokenizer.init(&lexer, file.tree.src, file.tree.fullpath)

	for token := tokenizer.scan(&lexer); token.kind != .EOF; token = tokenizer.scan(&lexer) {
		if token.kind == .Comment {
			read_suppression(file, token)

			continue
		}

		end := parser.end_pos(token)

		for line in token.pos.line ..= end.line {
			info := &file.lines[line - 1]

			info.has_code = true
			info.has_string |= token.kind == .String
		}
	}

	check_line_limits(file)
}

check_line_limits :: proc(file: ^Source_File) {
	code_lines := 0

	for info, index in file.lines {
		pos := tokenizer.Pos {
			file = file.tree.fullpath,
			line = index + 1,
			column = 1,
		}
		length := line_width(info.text)

		if length > MAX_COLUMNS && !info.has_string && !contains_url(info.text) {
			report(file, pos, .Max_Len, fmt.tprintf("Line has %d columns. Maximum is %d.", length, MAX_COLUMNS))
		}

		if info.has_code && strings.trim_space(info.text) != "" {
			code_lines += 1
		}

		if code_lines == MAX_CODE_LINES + 1 {
			report(file, pos, .Max_Lines, "File exceeds 500 lines of code.")
			code_lines += 1
		}
	}
}

line_width :: proc(text: string) -> int {
	width := 0

	for ch in text {
		width += 2 - width % 2 if ch == '\t' else 1
	}

	return width
}

contains_url :: proc(text: string) -> bool {
	remaining := text

	for {
		index := strings.index(remaining, "://")

		if index < 0 {
			return false
		}

		before := len(text) - len(remaining) + index - 1
		after := index + 3

		if before >= 0 && after < len(remaining) && !byte_in(text[before], ":/?#") && !byte_in(remaining[after], "?#") {
			return true
		}

		remaining = remaining[after:]
	}
}

read_suppression :: proc(file: ^Source_File, token: tokenizer.Token) {
	is_line := strings.has_prefix(token.text, "//")
	body := strings.trim_space(token.text[2:])

	if !strings.has_prefix(body, SUPPRESSION_PREFIX) {
		return
	}

	rule_text, separator, reason := strings.partition(body, " -- ")
	command, _, name := strings.partition(rule_text, " ")

	if is_line && command == "odin-lint-disable-next-line" && separator != "" && strings.trim_space(reason) != "" {
		for rule in Rule {
			if name == rule_names[rule] && rule != .Suppression {
				append(&file.suppressions, Suppression{token.pos, rule, false})

				return
			}
		}
	}

	append(
		&file.findings,
		Finding {
			token.pos,
			.Suppression,
			"Use // odin-lint-disable-next-line <rule> -- <reason> with a known rule and reason.",
		},
	)
}

finish_suppressions :: proc(file: ^Source_File) {
	for suppression in file.suppressions {
		if !suppression.used {
			message := fmt.tprintf("Unused suppression for %s.", rule_names[suppression.rule])

			append(&file.findings, Finding{suppression.pos, .Suppression, message})
		}
	}
}

has_blank_line :: proc(file: ^Source_File, before, after: int) -> bool {
	for line in before + 1 ..< after {
		if strings.trim_space(file.lines[line - 1].text) == "" {
			return true
		}
	}

	return false
}
