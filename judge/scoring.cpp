#include "scoring.hpp"
#include <algorithm>
#include <cmath>
#include <map>
#include <set>
#include <stdexcept>
#include <yaml-cpp/yaml.h>

namespace waaa {
using Json = nlohmann::json;

static void keys(const YAML::Node& map, std::set<std::string> allowed) {
	if (!map.IsMap())
		throw std::invalid_argument("expected a YAML mapping");
	for (const auto& entry : map) {
		auto key = entry.first.as<std::string>();
		if (!allowed.erase(key))
			throw std::invalid_argument("unknown or duplicate YAML key: " + key);
	}
}

static double positive(const YAML::Node& node) {
	double n = node.as<double>();
	if (!std::isfinite(n) || n <= 0 || n > 1e12)
		throw std::invalid_argument("invalid scoring range");
	return n;
}

Policy Policy::load(const std::filesystem::path& file, const Json& cases) {
	if (std::filesystem::file_size(file) > 65536)
		throw std::invalid_argument("policy exceeds 64 KiB");
	auto root = YAML::LoadFile(file.string());
	keys(root, {"evaluation", "scoring", "feedback"});
	auto evaluation = root["evaluation"];
	keys(evaluation, {"stop"});
	std::string stop = evaluation["stop"].as<std::string>();
	if (stop != "first-failure" && stop != "never")
		throw std::invalid_argument("invalid evaluation.stop");
	Policy policy;
	policy.stop_on_failure = stop == "first-failure";
	if (auto feedback = root["feedback"]) {
		keys(feedback, {"showFailedCase", "showPerformance"});
		if (auto show = feedback["showPerformance"]) policy.show_performance = show.as<bool>();
		if (auto show = feedback["showFailedCase"])
			policy.show_failed_case = show.as<bool>();
	}
	auto scoring = root["scoring"];
	if (!scoring)
		return policy;
	if (policy.stop_on_failure)
		throw std::invalid_argument("scored evaluation must run all cases");
	keys(scoring, {"rawMaximum", "groups"});
	if (scoring["rawMaximum"])
		policy.raw_maximum = positive(scoring["rawMaximum"]);
	auto groups = scoring["groups"];
	if (!groups.IsSequence() || !groups.size())
		throw std::invalid_argument("expected scoring groups");
	std::set<std::string> assigned, group_ids;
	for (const auto& item : groups) {
		keys(item, {"id", "points", "method", "cases", "requires"});
		Group group;
		group.id = item["id"].as<std::string>();
		group.maximum = positive(item["points"]);
		group.method = item["method"].as<std::string>();
		if (group.method != "mean" && group.method != "min" && group.method != "all")
			throw std::invalid_argument("invalid group method");
		if (item["cases"].IsScalar() && item["cases"].Scalar() == "*") {
			for (const auto& member : cases.items())
				group.cases.push_back(member.key());
		} else
			group.cases = item["cases"].as<std::vector<std::string>>();
		if (group.cases.empty())
			throw std::invalid_argument("empty scoring group");
		for (const auto& id : group.cases) {
			if (!cases.contains(id) || !assigned.insert(id).second)
				throw std::invalid_argument("missing or duplicated scoring case: " + id);
		}
		if (item["requires"])
			group.prerequisites = item["requires"].as<std::vector<std::string>>();
		for (const auto& id : group.prerequisites)
			if (!group_ids.count(id))
				throw std::invalid_argument("prerequisite must precede this group: " + id);
		if (group.id.empty() || !group_ids.insert(group.id).second)
			throw std::invalid_argument("empty or duplicate group id");
		policy.groups.push_back(std::move(group));
	}
	if (assigned.size() != cases.size())
		throw std::invalid_argument("unscored cases");
	return policy;
}

Json Policy::score(const Json& results) const {
	std::map<std::string, double> completion;
	for (const auto& row : results) {
		const std::string verdict = row.at("verdict");
		if (verdict == "JE" || verdict == "SKIPPED")
			throw std::logic_error("incomplete evaluation");
		double ratio = verdict == "AC" ? 1 : 0;
		if (verdict == "POINTS") {
			ratio = row.at("checker").at("points").get<double>() / raw_maximum;
			if (!std::isfinite(ratio) || ratio < 0 || ratio > 1)
				throw std::invalid_argument("checker points outside configured range");
		}
		completion.emplace(row.at("id").get<std::string>(), ratio);
	}
	double total = 0, maximum = 0;
	std::set<std::string> fully_solved;
	Json scores = Json::array();
	for (const auto& group : groups) {
		double sum = 0, minimum = 1;
		for (const auto& id : group.cases) {
			double ratio = completion.at(id);
			sum += ratio;
			minimum = std::min(minimum, ratio);
		}
		double ratio = minimum;
		if (group.method == "mean")
			ratio = sum / group.cases.size();
		if (group.method == "all")
			ratio = minimum == 1 ? 1 : 0;
		bool eligible = std::all_of(group.prerequisites.begin(), group.prerequisites.end(),
									[&](const auto& id) { return fully_solved.count(id); });
		if (eligible && minimum == 1)
			fully_solved.insert(group.id);
		double earned = eligible ? ratio * group.maximum : 0;
		total += earned;
		maximum += group.maximum;
		scores.push_back(
			{{"id", group.id}, {"score", earned}, {"maximum", group.maximum}, {"eligible", eligible}});
	}
	return {{"score", total}, {"maximum", maximum}, {"groups", scores}};
}
} // namespace waaa
