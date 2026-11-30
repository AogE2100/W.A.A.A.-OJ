#pragma once

#include <charconv>
#include <cmath>
#include <concepts>
#include <functional>
#include <limits>
#include <locale>
#include <map>
#include <span>
#include <sstream>
#include <stdexcept>
#include <string>
#include <string_view>
#include <vector>

namespace csitest {

// An opt-in interpretation of the generator's argv. The seed has already been removed.
class options {
	struct entry {
		std::string text;
		bool used = false;
	};
	std::map<std::string, entry, std::less<>> named_;
	std::vector<entry> positional_;

	static bool digit(char c) { return c >= '0' && c <= '9'; }
	static bool letter(char c) { return (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z'); }
	static std::string_view key_part(std::string_view arg) {
		if (!arg.starts_with('-')) return {};
		arg.remove_prefix(arg.starts_with("--") ? 2 : 1);
		return !arg.empty() && letter(arg.front()) ? arg : std::string_view{};
	}

	// Convert exact decimal/scientific input to digits without passing large integers through double.
	template <std::integral T> static bool integral(std::string_view text, T& result) {
		bool negative = text.starts_with('-');
		if (negative || text.starts_with('+')) text.remove_prefix(1);
		const auto e = text.find_first_of("eE");
		auto mantissa = text.substr(0, e);
		int exponent = 0;
		if (e != text.npos) {
			auto exp = text.substr(e + 1);
			if (exp.starts_with('+')) {
				exp.remove_prefix(1);
				if (exp.starts_with('-')) return false;
			}
			if (exp.empty()) return false;
			auto parsed = std::from_chars(exp.data(), exp.data() + exp.size(), exponent);
			if (parsed.ec != std::errc{} || parsed.ptr != exp.data() + exp.size()) return false;
		}
		std::string digits;
		const auto dot = mantissa.find('.');
		for (std::size_t i = 0; i < mantissa.size(); ++i) {
			if (i == dot) continue;
			if (!digit(mantissa[i])) return false;
			digits += mantissa[i];
		}
		if (digits.empty()) return false;
		auto first = digits.find_first_not_of('0');
		if (first == digits.npos) { result = 0; return true; }
		digits.erase(0, first);
		const auto fraction = dot == mantissa.npos ? 0 : mantissa.size() - dot - 1;
		const auto shift = static_cast<long long>(exponent) - static_cast<long long>(fraction);
		if (shift < 0) {
			const auto trim = static_cast<std::size_t>(-shift);
			if (trim >= digits.size() || digits.find_first_not_of('0', digits.size() - trim) != digits.npos)
				return false;
			digits.resize(digits.size() - trim);
		} else {
			if (shift > std::numeric_limits<T>::digits10 + 1) return false;
			digits.append(static_cast<std::size_t>(shift), '0');
		}
		if (negative) digits.insert(digits.begin(), '-');
		auto parsed = std::from_chars(digits.data(), digits.data() + digits.size(), result);
		return parsed.ec == std::errc{} && parsed.ptr == digits.data() + digits.size();
	}

	template <class T> static T read(entry& item, const std::string& label) {
		const auto& text = item.text;
		item.used = true;
		T value{};
		if constexpr (std::same_as<T, std::string>) return text;
		else if constexpr (std::same_as<T, bool>) {
			if (text == "true" || text == "1") return true;
			if (text == "false" || text == "0") return false;
		} else if constexpr (std::integral<T>) {
			if (integral(text, value)) return value;
		} else {
			static_assert(std::floating_point<T>, "options support numbers, bool and std::string");
			std::istringstream stream(text);
			stream.imbue(std::locale::classic());
			if ((stream >> std::noskipws >> value) && stream.eof() && std::isfinite(value)) return value;
		}
		throw std::invalid_argument("invalid value for " + label + ": " + text);
	}

public:
	explicit options(std::span<const std::string_view> args) {
		bool positional_only = false;
		for (std::size_t i = 0; i < args.size(); ++i) {
			const auto arg = args[i];
			if (!positional_only && arg == "--") { positional_only = true; continue; }
			auto key = positional_only ? std::string_view{} : key_part(arg);
			if (key.empty()) { positional_.push_back({std::string(arg)}); continue; }
			std::string_view value = "true";
			const auto eq = key.find('=');
			if (eq != key.npos) {
				value = key.substr(eq + 1);
				key = key.substr(0, eq);
			} else if (key.size() > 1 && digit(key[1])) {
				value = key.substr(1);
				key = key.substr(0, 1);
			} else if (i + 1 < args.size() && args[i + 1] != "--" && key_part(args[i + 1]).empty()) {
				value = args[++i];
			}
			if (!named_.emplace(std::string(key), entry{std::string(value)}).second)
				throw std::invalid_argument("duplicate generator option: " + std::string(key));
		}
	}

	bool has(std::string_view name) {
		auto it = named_.find(name);
		if (it == named_.end()) return false;
		it->second.used = true;
		return true;
	}
	template <class T> T get(std::string_view name) {
		auto it = named_.find(name);
		if (it == named_.end()) throw std::invalid_argument("missing generator option: " + std::string(name));
		return read<T>(it->second, "--" + std::string(name));
	}
	template <class T> T get(std::string_view name, T fallback) {
		return named_.contains(name) ? get<T>(name) : fallback;
	}
	template <class T> T at(std::size_t index) {
		if (index >= positional_.size()) throw std::invalid_argument("missing positional argument " + std::to_string(index));
		return read<T>(positional_[index], "argument " + std::to_string(index));
	}
	template <class T> T at(std::size_t index, T fallback) {
		return index < positional_.size() ? at<T>(index) : fallback;
	}
	void finish() const {
		for (const auto& [key, value] : named_)
			if (!value.used) throw std::invalid_argument("unused generator option: " + key);
		for (std::size_t i = 0; i < positional_.size(); ++i)
			if (!positional_[i].used) throw std::invalid_argument("unused positional argument " + std::to_string(i));
	}
};

} // namespace csitest
