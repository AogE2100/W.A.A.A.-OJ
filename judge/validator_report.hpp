#pragma once

#include <algorithm>
#include <charconv>
#include <cstdint>
#include <sstream>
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
		if (!point.groups.empty()) {
			if (!point.write_index(dir / "markup.idx")) { partial = true; return; }
			Json entry = {{"point", id}, {"slot", slot}, {"groups", point.groups.size()}};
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
		if (!markup.empty()) result["markupAttempt"] = root.filename().string();
	}
};

} // namespace waaa
