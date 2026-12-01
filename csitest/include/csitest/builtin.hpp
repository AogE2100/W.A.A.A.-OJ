#pragma once

#include "builtin_rules.hpp"
#include "checker.hpp"
#include <algorithm>
#include <functional>

namespace csitest {

namespace detail {
inline bool more(input& in) {
	in.skip_whitespace();
	return !in.at_end();
}

inline bool same_words(const std::string& first, const std::string& second) {
	std::istringstream a(first), b(second);
	a.imbue(std::locale::classic());
	b.imbue(std::locale::classic());
	std::string x, y;
	while (a >> x)
		if (!(b >> y) || x != y)
			return false;
	return !(b >> y);
}

inline std::string yes_no(input& in) {
	auto text = in.token("YES/NO");
	for (auto& c : text)
		if (c >= 'a' && c <= 'z')
			c = static_cast<char>(c - 'a' + 'A');
	in.require(text == "YES" || text == "NO", "expected YES or NO");
	return text;
}

inline decision mismatch(std::size_t index) {
	return decision::wa("difference at item " + std::to_string(index));
}

inline decision compare_lines(input& output, input& answer, item_format format) {
	for (std::size_t i = 1; !answer.at_end(); ++i) {
		const auto expected = answer.line("answer");
		if (expected.empty() && answer.at_end())
			break;
		if (output.at_end())
			return mismatch(i);
		const auto actual = output.line("output");
		if (format == item_format::line ? expected != actual : !same_words(expected, actual))
			return mismatch(i);
	}
	return decision::ac();
}

template <class T> T read_integer(input& in) {
	return in.integer_token("integer", std::numeric_limits<T>::min(), std::numeric_limits<T>::max());
}

inline std::vector<long long> sorted_integers(input& in) {
	std::vector<long long> values;
	while (more(in))
		values.push_back(read_integer<long long>(in));
	std::sort(values.begin(), values.end());
	return values;
}

template <class Read, class Equal = std::equal_to<>>
decision compare_tokens(const builtin_rule& rule, input& output, input& answer, Read read, Equal equal = {}) {
	const bool missing_is_pe = rule.single || rule.format == item_format::real;
	for (std::size_t i = 1; rule.single || more(answer); ++i) {
		answer.skip_whitespace();
		if (!more(output))
			return missing_is_pe ? decision::pe("missing output") : mismatch(i);
		const auto expected = read(answer);
		if (!equal(expected, read(output)))
			return mismatch(i);
		if (rule.single)
			return more(answer) ? decision::fail("extra tokens in answer") : decision::ac();
	}
	// For real sequences, check() classifies trailing non-whitespace as PE.
	if (rule.format != item_format::real && more(output))
		return decision::wa("extra output tokens");
	return decision::ac();
}
} // namespace detail

inline decision compare(std::string_view kind, input& output, input& answer) {
	using namespace detail;
	const auto* rule = find_builtin(kind);
	if (!rule)
		return decision::fail("unknown comparison");

	switch (rule->format) {
	case item_format::line:
	case item_format::line_words:
		return compare_lines(output, answer, rule->format);
	case item_format::integer_multiset: {
		const auto expected = sorted_integers(answer);
		return expected == sorted_integers(output) ? decision::ac() : decision::wa("different integer multisets");
	}
	case item_format::word:
		return compare_tokens(*rule, output, answer, [](input& in) { return in.token("word"); });
	case item_format::yes_no:
		return compare_tokens(*rule, output, answer, yes_no);
	case item_format::int32:
		return compare_tokens(*rule, output, answer, read_integer<int>);
	case item_format::int64:
		return compare_tokens(*rule, output, answer, read_integer<long long>);
	case item_format::real:
		return compare_tokens(*rule, output, answer, [](input& in) {
			constexpr auto bound = std::numeric_limits<double>::max();
			return in.real("real", -bound, bound);
		}, [&](double expected, double actual) {
			return std::abs(actual - expected) <= (rule->tolerance + 1e-15) * std::max(1.0, std::abs(expected));
		});
	}
	return decision::fail("unknown comparison");
}

inline int check_builtin(int argc, char** argv, std::string_view kind) {
	return check(argc, argv, [&](input&, input& output, input& answer) {
		return compare(kind, output, answer);
	});
}

} // namespace csitest
