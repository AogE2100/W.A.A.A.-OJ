#pragma once

#include <algorithm>
#include <charconv>
#include <cstdint>
#include <sstream>
#include <set>
#include <filesystem>
#include <fstream>
#include <map>
#include <nlohmann/json.hpp>
#include <string>
#include <string_view>
#include <tuple>
#include <vector>

namespace waaa {

// Only offsets inside this attempt's validated input can enter the private download index.
class ValidatorReport {
	using Field = std::tuple<std::string, std::string, std::string>;
	using Offset = std::uint64_t;
	using Span = std::pair<Offset, Offset>;
	using Json = nlohmann::json;
	std::map<Field, std::pair<std::string, std::string>> bounds;
	std::map<std::string, std::string> features;
	std::set<std::string> variables;
	Json markup = Json::array();
	unsigned reported = 0;
	bool partial = false;

	static bool number(const std::string& text, Offset& value) {
		const auto end = text.data() + text.size();
		auto parsed = std::from_chars(text.data(), end, value);
		return parsed.ec == std::errc{} && parsed.ptr == end;
	}
	static bool valid_text(const std::string& text) {
		return !text.empty() && text.size() <= 96 && std::none_of(text.begin(), text.end(),
			[](unsigned char c) { return c < 32 || c == 127; });
	}

	struct Point {
		std::map<Field, unsigned> bounds;
		std::map<std::string, bool> features;
		std::vector<Span> groups;
		std::vector<unsigned> ids;
		std::set<std::string> variables;
		bool partial = false;

		bool read(std::istream& in, Offset bytes) {
			std::string line;
			if (!std::getline(in, line) || line != "catsilicide-observations-1") return false;
			while (std::getline(in, line)) {
				if (line == "complete" || line == "partial") {
					partial = line == "partial";
					return in.peek() == std::char_traits<char>::eof();
				}
				if (line.size() > 400) return false;
				std::istringstream row(line);
				std::vector<std::string> cols;
				for (std::string cell; std::getline(row, cell, '\t');) {
					if (!valid_text(cell)) return false;
					cols.push_back(cell);
				}
				if (line.empty() || line.back() == '\t') return false;
				Offset a{}, b{};
				if (cols.size() == 5 && cols[0] == "B" && number(cols[4], a) && a <= 3 && bounds.size() < 256) {
					if (!bounds.emplace(Field{cols[1], cols[2], cols[3]}, a).second) return false;
				} else if (cols.size() == 3 && cols[0] == "F" && number(cols[2], a) && a <= 1 && features.size() < 256) {
					if (!features.emplace(cols[1], a != 0).second) return false;
				} else if (cols.size() == 3 && cols[0] == "M" && number(cols[1], a) && number(cols[2], b)
						&& a <= b && b <= bytes && (groups.empty() || a >= groups.back().second) && groups.size() < 10000) {
					groups.emplace_back(a, b);
				} else return false;
			}
			return false;
		}

		bool read_overview(std::istream& in) {
			struct Range { std::string low = "?", high = "?"; unsigned flags = 0; };
			std::map<std::string, Range> ranges;
			std::string line;
			while (std::getline(in, line)) {
				const auto open = line.find('"'), close = line.rfind('"');
				if (open == line.npos || open == close) return false;
				const auto type = line.substr(0, open), name = line.substr(open + 1, close - open - 1);
				const auto tail = line.substr(close + 1);
				if (!valid_text(name)) return false;
				if (type == "variable " && tail.empty()) {
					variables.insert(name);
				} else if (type == "feature " && (tail == ":" || tail == ": hit")) {
					features[name] = tail == ": hit";
				} else if (type.empty() && (tail == ":" || tail == ": min-value-hit" ||
						tail == ": max-value-hit" || tail == ": min-value-hit max-value-hit")) {
					ranges[name].flags = unsigned(tail.find("min-value-hit") != tail.npos)
						| (unsigned(tail.find("max-value-hit") != tail.npos) << 1);
				} else if (type == "constant-bounds " && tail.compare(0, 2, ": ") == 0) {
					std::istringstream values(tail.substr(2));
					auto& range = ranges[name];
					std::string extra;
					if (!(values >> range.low >> range.high) || values >> extra ||
							!valid_text(range.low) || !valid_text(range.high)) return false;
				} else return false;
				if (ranges.size() > 256 || variables.size() > 256 || features.size() > 256) return false;
			}
			for (const auto& [name, range] : ranges)
				bounds[{name, range.low, range.high}] = range.flags;
			return in.eof() && !in.bad();
		}

		bool read_markup(std::istream& markup, std::istream& input) {
			char header[4];
			if (!markup.read(header, 4) || std::string_view(header, 4) != "MU\xF3\x01") return false;
			Offset offset = 0, start = 0;
			unsigned id = 0;
			std::map<unsigned, Span> spans;
			for (int c; (c = markup.get()) != EOF;) {
				if (c == '!') {
					if (markup.get() != 'c') return false;
					std::string digits;
					while ((c = markup.get()) >= '0' && c <= '9') {
						if (digits.size() >= 10) return false;
						digits.push_back(static_cast<char>(c));
					}
					Offset next{};
					if (c != ';' || !number(digits, next) || !next || next > 1073741823) return false;
					if (id) spans[id] = {start, offset};
					if (spans.size() > 10000) return false;
					id = static_cast<unsigned>(next);
					start = offset;
				} else {
					if (c == '\\') {
						c = markup.get();
						if (c != '\\' && c != '!') return false;
					}
					if (input.get() != c) return false;
					++offset;
				}
			}
			if (input.get() != EOF || input.bad() || markup.bad()) return false;
			if (id) spans[id] = {start, offset};
			if (spans.size() > 10000) return false;
			for (const auto& [key, span] : spans) {
				ids.push_back(key);
				groups.push_back(span);
			}
			return true;
		}

		bool write_index(const std::filesystem::path& path) const {
			std::ofstream index(path, std::ios::binary);
			for (auto [start, end] : groups)
				for (auto offset : {start, end})
					for (unsigned shift = 0; shift < 64; shift += 8)
						index.put(static_cast<char>((offset >> shift) & 255));
			index.close();
			return !index.fail();
		}
	};

public:
	static std::uintmax_t markup_limit(std::uintmax_t input_bytes) {
		// A literal byte takes at most two bytes, plus the header and numbered markers.
		return 4 + 2 * std::min<std::uintmax_t>(input_bytes, std::uintmax_t{8} << 30) + 13 * 10000;
	}

	void collect(const std::filesystem::path& file, const std::filesystem::path& dir,
				 const std::string& id, unsigned slot) {
		namespace fs = std::filesystem;
		std::error_code err;
		auto status = fs::symlink_status(file, err);
		if (status.type() == fs::file_type::not_found) return;
		Point point;
		if (!fs::is_regular_file(status) || fs::file_size(file, err) > 1024 * 1024 || err) {
			partial = true;
			return;
		}
		std::ifstream stream(file, std::ios::binary);
		const auto bytes = fs::file_size(dir / "input", err);
		if (err || !point.read(stream, bytes)) {
			partial = true;
			return;
		}
		merge(point, dir, id, slot);
	}

	void incomplete() { partial = true; }

	void collect_polygon(const std::filesystem::path& work, const std::filesystem::path& dir,
						 const std::string& id, unsigned slot) {
		namespace fs = std::filesystem;
		auto regular = [](const fs::path& path, Offset limit) {
			std::error_code err;
			return fs::is_regular_file(fs::symlink_status(path, err)) && fs::file_size(path, err) <= limit && !err;
		};
		Point point;
		const auto overview = work / "testlib-overview.log", markup_file = work / "testlib-markup.bin";
		bool reported_overview = false;
		if (regular(overview, 1024 * 1024)) {
			std::ifstream stream(overview, std::ios::binary);
			reported_overview = point.read_overview(stream);
		}
		if (!reported_overview) { point = {}; point.partial = true; }
		std::error_code err;
		const auto bytes = fs::file_size(dir / "input", err);
		if (!err && regular(markup_file, markup_limit(bytes))) {
			std::ifstream stream(markup_file, std::ios::binary), input(dir / "input", std::ios::binary);
			if (!input || !point.read_markup(stream, input)) point.partial = true;
		} else if (err || bytes != 0 || fs::exists(fs::symlink_status(markup_file, err))) point.partial = true;
		merge(point, dir, id, slot);
	}

private:
	void merge(const Point& point, const std::filesystem::path& dir, const std::string& id, unsigned slot) {
		++reported;
		partial |= point.partial;
		for (const auto& [key, flags] : point.bounds) {
			if (bounds.size() >= 1024 && !bounds.count(key)) { partial = true; continue; }
			auto& [low, high] = bounds[key];
			if ((flags & 1) && low.empty()) low = id;
			if ((flags & 2) && high.empty()) high = id;
		}
		for (const auto& [name, hit] : point.features) {
			if (features.size() >= 1024 && !features.count(name)) { partial = true; continue; }
			auto& first = features[name];
			if (hit && first.empty()) first = id;
		}
		for (const auto& name : point.variables) {
			if (variables.size() < 1024 || variables.count(name)) variables.insert(name);
			else partial = true;
		}
		if (!point.groups.empty()) {
			if (!point.write_index(dir / "markup.idx")) { partial = true; return; }
			Json entry = {{"point", id}, {"slot", slot}, {"groups", point.groups.size()}};
			if (!point.ids.empty() && point.ids.back() != point.ids.size()) entry["ids"] = point.ids;
			markup.push_back(std::move(entry));
		}
	}

public:
	void attach(Json& result, const std::filesystem::path& root, std::size_t expected) const {
		if (!reported && !partial) return;
		Json ranges = Json::array(), marks = Json::array();
		for (const auto& [key, hits] : bounds) {
			const auto& [name, low, high] = key;
			ranges.push_back({{"name", name}, {"low", low}, {"high", high},
							   {"lowHit", hits.first}, {"highHit", hits.second}});
		}
		for (const auto& [name, hit] : features) marks.push_back({{"name", name}, {"hit", hit}});
		result["insights"] = {{"reported", reported}, {"expected", expected}, {"partial", partial},
			{"bounds", ranges}, {"features", marks}, {"markup", markup}};
		if (!variables.empty()) result["insights"]["variables"] = variables;
		if (!markup.empty()) result["markupAttempt"] = root.filename().string();
	}
};

} // namespace waaa
