#pragma once

#include "context.hpp"
#include "observations.hpp"
#include "pattern.hpp"
#include <array>
#include <charconv>
#include <cmath>
#include <concepts>
#include <cstddef>
#include <cstdlib>
#include <iostream>
#include <limits>
#include <locale>
#include <regex>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <system_error>
#include <utility>
#include <vector>
#ifdef _WIN32
#include <cstdio>
#include <fcntl.h>
#include <io.h>
#endif

namespace csitest {

class invalid_input : public std::runtime_error {
public:
	invalid_input(std::string message, bool contestant)
		: std::runtime_error(std::move(message)), contestant(contestant) {}
	const bool contestant;
};

class input {
public:
	explicit input(std::istream& source, bool contestant = false, detail::observations* notes = nullptr)
		: source_(source), contestant_(contestant), notes_(notes) {}
	bool at_end() const {
		return peek() == std::char_traits<char>::eof();
	}

	void skip_whitespace() {
		while (whitespace(peek()))
			take();
	}

	char character(std::string_view allowed) {
		if (at_end() || allowed.find(static_cast<char>(peek())) == std::string_view::npos)
			fail({}, "unexpected character", column_);
		return take();
	}

	void literal(std::string_view expected) {
		for (char c : expected) {
			if (peek() != static_cast<unsigned char>(c))
				fail({}, "expected literal: " + std::string(expected), column_);
			take();
		}
	}

	std::string token(std::string_view name, std::size_t max_bytes = 32U << 20) {
		const auto start = column_;
		std::string text;
		while (!at_end() && !whitespace(peek())) {
			if (text.size() == max_bytes)
				fail(name, "token exceeds byte limit", start);
			text.push_back(take());
		}
		if (text.empty())
			fail(name, "expected a token", start);
		return text;
	}

	std::string token(std::string_view name, const pattern& rule, std::size_t max_bytes = 32U << 20) {
		const auto start = column_;
		auto text = token(name, max_bytes);
		if (!rule.matches(text)) fail(name, "token does not match pattern", start);
		return text;
	}

	std::string token(std::string_view name, std::string_view rule, std::size_t max_bytes = 32U << 20) {
		return token(name, pattern(rule), max_bytes);
	}

	std::string token(std::string_view name, const std::regex& pattern, std::size_t max_bytes) {
		const auto start = column_;
		auto text = token(name, max_bytes);
		if (!std::regex_match(text, pattern))
			fail(name, "token does not match pattern", start);
		return text;
	}

	std::string word(std::string_view name, std::string_view alphabet, std::size_t min_size,
					 std::size_t max_size) {
		if (min_size > max_size)
			throw std::invalid_argument("word: invalid length bounds");
		const auto start = column_;
		auto value = token(name, max_size);
		if (value.size() < min_size || value.find_first_not_of(alphabet) != std::string::npos)
			fail(name, "word length or alphabet is invalid", start);
		return value;
	}

	std::string line(std::string_view name, std::size_t max_bytes = 32U << 20) {
		return read_line(name, max_bytes, nullptr);
	}

	std::string line(std::string_view name, const pattern& rule, std::size_t max_bytes = 32U << 20) {
		return read_line(name, max_bytes, &rule);
	}

	std::string line(std::string_view name, std::string_view rule, std::size_t max_bytes = 32U << 20) {
		return line(name, pattern(rule), max_bytes);
	}

private:
	std::string read_line(std::string_view name, std::size_t max_bytes, const pattern* rule) {
		if (at_end())
			fail(name, "expected a line", column_);
		const auto start = column_;
		std::string text;
		while (!at_end() && peek() != '\n' && peek() != '\r') {
			if (text.size() == max_bytes)
				fail(name, "line exceeds byte limit", start);
			text.push_back(take());
		}
		if (rule && !rule->matches(text)) fail(name, "line does not match pattern", start);
		optional_newline();
		return text;
	}

public:
	double real(std::string_view name, double low, double high) {
		if (!(low <= high))
			throw std::invalid_argument("real: invalid bounds");
		const auto start = column_;
		const auto text = token(name, 256);
		return decimal(name, text, start, low, high);
	}

	double fixed(std::string_view name, double low, double high, std::size_t min_places,
				 std::size_t max_places) {
		if (!(low <= high) || min_places > max_places)
			throw std::invalid_argument("fixed: invalid bounds");
		const auto start = column_;
		const auto text = token(name, 256);
		std::string_view digits(text);
		if (digits.starts_with('-'))
			digits.remove_prefix(1);
		const auto dot = digits.find('.');
		const auto whole = digits.substr(0, dot);
		const auto fraction = dot == digits.npos ? std::string_view{} : digits.substr(dot + 1);
		if (whole.empty() || (whole.size() > 1 && whole.front() == '0') ||
			whole.find_first_not_of("0123456789") != whole.npos ||
			(dot != digits.npos && fraction.empty()) || fraction.size() < min_places ||
			fraction.size() > max_places || fraction.find_first_not_of("0123456789") != fraction.npos)
			fail(name, "invalid fixed-point decimal or precision", start);
		return decimal(name, text, start, low, high);
	}

	template <class Check> void section(std::string_view label, Check check) {
		try {
			check(*this);
		} catch (const invalid_input& error) {
			throw invalid_input(std::string(label) + ": " + error.what(), error.contestant);
		}
	}

	void feature(std::string_view name, bool present) {
		if (notes_) notes_->feature(name, present);
	}

	// The bytes consumed by the callback are exactly the bytes offered for download.
	template<class Check> void test_case(Check check) {
		if (inside_case_) throw std::logic_error("nested test_case");
		const auto start = offset_;
		inside_case_ = true;
		try {
			section("case " + std::to_string(++group_number_), check);
		} catch (...) {
			inside_case_ = false;
			throw;
		}
		inside_case_ = false;
		if (notes_) notes_->group(start, offset_);
	}

private:
	double decimal(std::string_view name, const std::string& text, std::size_t start, double low,
				   double high) const {
		std::istringstream stream(text);
		stream.imbue(std::locale::classic());
		double value;
		if (!(stream >> std::noskipws >> value) || !stream.eof() || !std::isfinite(value) ||
			value < low || value > high)
			fail(name, "expected a finite decimal number within bounds", start);
		if (notes_) notes_->bounds(name, value, low, high);
		return value;
	}

public:
	template <class Read> auto sequence(std::size_t count, Read read, char separator = ' ') {
		using value_type = decltype(read(*this, std::size_t{}));
		std::vector<value_type> values;
		for (std::size_t i = 0; i < count; ++i) {
			if (i) {
				if (separator == '\n')
					newline();
				else
					character(std::string_view(&separator, 1));
			}
			values.push_back(read(*this, i));
		}
		return values;
	}

	// Read one canonical decimal integer at the cursor. Separators are always explicit.
	template <std::integral T>
		requires requires(const char* p, T& value) { std::from_chars(p, p, value); }
	T integer(std::string_view name, T low, T high) {
		if (low > high)
			throw std::invalid_argument("integer: minimum exceeds maximum");
		const auto start = column_;
		std::array<char, std::numeric_limits<T>::digits10 + 3> chars{};
		std::size_t size = 0;
		if (peek() == '-')
			chars[size++] = take();
		if (peek() < '0' || peek() > '9')
			fail(name, "expected a decimal integer", start);
		const bool zero = peek() == '0';
		do {
			if (size == chars.size())
				fail(name, "integer is too long", start);
			chars[size++] = take();
		} while (peek() >= '0' && peek() <= '9');
		if (zero && size > 1)
			fail(name, "leading zero or negative zero", start);
		T value{};
		const auto result = std::from_chars(chars.data(), chars.data() + size, value);
		if (result.ec != std::errc{} || value < low || value > high) {
			fail(name,
				 "expected an integer in [" + std::to_string(low) + ", " + std::to_string(high) + "]",
				 start);
		}
		if (notes_) notes_->bounds(name, value, low, high);
		return value;
	}

	// A checker reads a whole numeric field. integer() also supports adjacent literals.
	template <std::integral T>
	T integer_token(std::string_view name, T low, T high) {
		const auto start = column_;
		const auto value = integer(name, low, high);
		if (!at_end() && !whitespace(peek()))
			fail(name, "invalid integer token", start);
		return value;
	}

	void space() {
		if (peek() != ' ')
			fail({}, "expected one space", column_);
		take();
	}

	void allow_crlf(bool enabled = true) {
		allow_crlf_ = enabled;
	}

	void newline() {
		if (peek() == '\r') {
			if (!allow_crlf_)
				fail({}, "expected LF newline, found CR", column_);
			take();
		}
		if (peek() != '\n')
			fail({}, "expected a newline", column_);
		take();
	}

	void optional_newline() {
		if (peek() == '\r' || peek() == '\n')
			newline();
	}

	void end() {
		if (peek() != std::char_traits<char>::eof())
			fail({}, "unexpected trailing data", column_);
	}

	void require(bool condition, std::string_view message) const {
		if (!condition)
			fail({}, message, column_);
	}

private:
	static bool whitespace(int c) {
		return c == ' ' || (c >= '\t' && c <= '\r');
	}
	std::istream& source_;
	bool contestant_;
	bool allow_crlf_ = false;
	detail::observations* notes_;
	std::uint64_t offset_ = 0;
	std::uint64_t group_number_ = 0;
	bool inside_case_ = false;
	std::size_t line_ = 1;
	std::size_t column_ = 1;

	int peek() const {
		const int c = source_.peek();
		if (source_.bad() || (source_.fail() && !source_.eof()))
			throw std::ios_base::failure("input read failed");
		return c;
	}

	char take() {
		const auto c = source_.get();
		if (c == std::char_traits<char>::eof())
			throw std::ios_base::failure("input read failed");
		++offset_;
		if (c == '\n') {
			++line_;
			column_ = 1;
		} else
			++column_;
		return static_cast<char>(c);
	}

	[[noreturn]] void fail(std::string_view name, std::string_view message, std::size_t column) const {
		throw invalid_input("line " + std::to_string(line_) + ", column " + std::to_string(column) +
								(name.empty() ? ": " : " (" + std::string(name) + "): ") +
								std::string(message),
							contestant_);
	}
};

template <class Check>
int validate(Check check, std::istream& source = std::cin, std::ostream& errors = std::cerr) {
	try {
#ifdef _WIN32
		// The Windows CRT would otherwise translate CRLF to LF before validation.
		struct stdin_mode_guard {
			int previous = -1;
			~stdin_mode_guard() { if (previous != -1) _setmode(_fileno(stdin), previous); }
		} stdin_mode;
		if (&source == &std::cin) {
			stdin_mode.previous = _setmode(_fileno(stdin), _O_BINARY);
			if (stdin_mode.previous == -1) throw std::ios_base::failure("cannot read stdin in binary mode");
		}
#endif
		detail::observations notes;
		const auto* enabled = std::getenv("CATSILICIDE_OBSERVE");
		const bool observe = enabled && std::string_view(enabled) == "1";
		input in(source, false, observe ? &notes : nullptr);
		check(in);
		in.end();
		if (observe) {
			std::ofstream sidecar("catsilicide-observations", std::ios::binary);
			if (sidecar) notes.write(sidecar);
		}
		return 0;
	} catch (const invalid_input& error) {
		errors << error.what() << '\n';
		return 1;
	} catch (const std::exception& error) {
		errors << "validator error: " << error.what() << '\n';
		return 70;
	}
}

} // namespace csitest
