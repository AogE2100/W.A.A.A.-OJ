#pragma once

#include <filesystem>
#include <map>
#include <nlohmann/json.hpp>
#include <string>
#include <vector>

namespace waaa {
struct Group {
	std::string id;
	std::string method;
	double maximum;
	std::vector<std::string> cases;
	std::vector<std::string> prerequisites;
};

struct Policy {
	std::string testset;
	bool stop_on_failure = true;
	bool show_failed_case = false;
	bool show_performance = false;
	bool show_cases = true;
	double raw_maximum = 1;
	std::vector<Group> groups;
	std::map<std::string, std::string> case_groups;
	std::string group_for(const std::string& id) const;
	static Policy load(const std::filesystem::path& file, const nlohmann::json& cases);
	nlohmann::json score(const nlohmann::json& results) const;
};
} // namespace waaa
