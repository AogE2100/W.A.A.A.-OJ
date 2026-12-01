#pragma once

#include <string_view>

namespace csitest::detail {

enum class item_format { line, line_words, word, yes_no, int32, int64, integer_multiset, real };

struct builtin_rule {
	std::string_view name;
	item_format format;
	bool single = false;
	double tolerance = 0;
};

inline constexpr builtin_rule builtin_rules[] = {
	{"fcmp", item_format::line},
	{"lcmp", item_format::line_words},
	{"wcmp", item_format::word},
	{"yesno", item_format::yes_no, true},
	{"nyesno", item_format::yes_no},
	{"icmp", item_format::int32, true},
	{"ncmp", item_format::int64},
	{"uncmp", item_format::integer_multiset},
	{"dcmp", item_format::real, true, 1e-6},
	{"rcmp4", item_format::real, false, 1e-4},
	{"rcmp6", item_format::real, false, 1e-6},
	{"rcmp9", item_format::real, false, 1e-9},
};

inline constexpr const builtin_rule* find_builtin(std::string_view name) {
	for (const auto& rule : builtin_rules)
		if (rule.name == name)
			return &rule;
	return nullptr;
}

} // namespace csitest::detail
