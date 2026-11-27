#pragma once

#include "isolate.hpp"

namespace waaa {
struct Dialogue {
	std::vector<Execution> contestants;
	Execution interactor;
	std::vector<bool> contestant_overflow;
	bool interactor_overflow;
};
Dialogue converse(const std::vector<Box*>& contestants,
				  const std::vector<std::vector<std::string>>& commands, Limits limits, Box& interactor,
				  const std::vector<std::string>& manager_command, const fs::path& root);
} // namespace waaa
