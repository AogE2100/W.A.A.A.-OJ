#pragma once

#include "checker.hpp"
#include <algorithm>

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

template <class T> T numeric_token(input& in) {
	auto text = in.token("integer", 64);
	std::istringstream stream(text);
	input parsed(stream);
	try {
		auto n = parsed.integer("integer", std::numeric_limits<T>::min(), std::numeric_limits<T>::max());
		parsed.end();
		return n;
	} catch (const invalid_input&) {
		in.require(false, "invalid integer token");
		throw;
	}
}
} // namespace detail

inline decision compare(std::string_view kind, input& output, input& answer) {
	using detail::more;
	const auto mismatch = [](std::size_t i) {
		return decision::wa("difference at item " + std::to_string(i));
	};
	if (kind == "lcmp" || kind == "fcmp") {
		for (std::size_t i = 1; !answer.at_end(); ++i) {
			auto expected = answer.line("answer");
			if (expected.empty() && answer.at_end())
				break;
			if (output.at_end())
				return mismatch(i);
			auto actual = output.line("output");
			if (kind == "fcmp" ? expected != actual : !detail::same_words(expected, actual))
				return mismatch(i);
		}
		return decision::ac();
	}
	if (kind == "uncmp") {
		auto numbers = [](input& stream) {
			std::vector<long long> values;
			while (more(stream))
				values.push_back(detail::numeric_token<long long>(stream));
			std::sort(values.begin(), values.end());
			return values;
		};
		const auto expected = numbers(answer);
		return expected == numbers(output) ? decision::ac()
										   : decision::wa("different integer multisets");
	}
	const bool single = kind == "icmp" || kind == "yesno" || kind == "dcmp";
	const bool floating = kind == "dcmp" || kind == "rcmp4" || kind == "rcmp6" || kind == "rcmp9";
	for (std::size_t i = 1; (single && i == 1) || more(answer); ++i) {
		answer.skip_whitespace();
		if (!more(output)) {
			if (single || floating)
				return decision::pe("missing output");
			return mismatch(i);
		}
		bool equal;
		if (kind == "wcmp") {
			const auto expected = answer.token("answer");
			equal = output.token("output") == expected;
		} else if (kind == "nyesno" || kind == "yesno") {
			const auto expected = detail::yes_no(answer);
			equal = detail::yes_no(output) == expected;
		} else if (kind == "icmp" || kind == "ncmp") {
			if (kind == "icmp") {
				const auto expected = detail::numeric_token<int>(answer);
				equal = detail::numeric_token<int>(output) == expected;
			} else {
				const auto expected = detail::numeric_token<long long>(answer);
				equal = detail::numeric_token<long long>(output) == expected;
			}
		} else if (floating) {
			const auto bound = std::numeric_limits<double>::max();
			const auto expected = answer.real("answer", -bound, bound);
			const auto actual = output.real("output", -bound, bound);
			const double tolerance = kind == "rcmp4" ? 1e-4 : kind == "rcmp9" ? 1e-9 : 1e-6;
			equal =
				std::abs(actual - expected) <= (tolerance + 1e-15) * std::max(1.0, std::abs(expected));
		} else
			return decision::fail("unknown comparison");
		if (!equal)
			return mismatch(i);
		if (single)
			break;
	}
	if (single && more(answer))
		return decision::fail("extra tokens in answer");
	if (!single && !floating && more(output))
		return decision::wa("extra output tokens");
	return decision::ac();
}

} // namespace csitest
