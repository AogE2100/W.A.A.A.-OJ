#pragma once

#include <charconv>
#include <cstdint>
#include <fstream>
#include <map>
#include <string>
#include <string_view>
#include <tuple>
#include <utility>
#include <vector>

namespace csitest::detail {

// Optional diagnostics. Limits apply only to the report, never to the input being validated.
class observations {
	using field = std::tuple<std::string, std::string, std::string>;
	std::map<field, unsigned> fields_;
	std::map<std::string, bool> features_;
	std::vector<std::pair<std::uint64_t, std::uint64_t>> groups_;
	bool clipped_ = false;

	bool label(std::string_view name) {
		if (name.empty()) return false;
		if (name.size() > 96 || name.find_first_of("\t\r\n") != name.npos || name.find('\0') != name.npos) {
			clipped_ = true;
			return false;
		}
		return true;
	}
	template<class T> static std::string number(T value) {
		char buffer[64];
		auto result = std::to_chars(buffer, buffer + sizeof(buffer), value);
		return {buffer, result.ptr};
	}

public:
	template<class T> void bounds(std::string_view name, T value, T low, T high) {
		if (!label(name)) return;
		field key{std::string(name), number(low), number(high)};
		if (fields_.size() >= 256 && !fields_.contains(key)) { clipped_ = true; return; }
		fields_[std::move(key)] |= unsigned(value == low) | (unsigned(value == high) << 1);
	}
	void feature(std::string_view name, bool present) {
		if (!label(name)) return;
		const std::string key(name);
		if (features_.size() >= 256 && !features_.contains(key)) { clipped_ = true; return; }
		features_[key] |= present;
	}
	void group(std::uint64_t start, std::uint64_t end) {
		if (groups_.size() == 10000) { clipped_ = true; return; }
		groups_.emplace_back(start, end);
	}
	void write(std::ostream& out) const {
		out << "catsilicide-observations-1\n";
		for (const auto& [key, flags] : fields_) {
			const auto& [name, low, high] = key;
			out << "B\t" << name << '\t' << low << '\t' << high << '\t' << flags << '\n';
		}
		for (const auto& [key, hit] : features_) out << "F\t" << key << '\t' << int(hit) << '\n';
		for (const auto& [start,end] : groups_) out << "M\t" << start << '\t' << end << '\n';
		out << (clipped_ ? "partial" : "complete") << '\n';
	}
};

} // namespace csitest::detail
