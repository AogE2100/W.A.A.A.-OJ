#pragma once

#include <cstdlib>
#include <string_view>

namespace csitest {

inline std::string_view testset() {
	const auto* name = std::getenv("CATSILICIDE_TESTSET");
	return name && *name ? std::string_view(name) : "tests";
}

inline std::string_view group() {
	const auto* name = std::getenv("CATSILICIDE_GROUP");
	return name ? std::string_view(name) : std::string_view{};
}

} // namespace csitest
