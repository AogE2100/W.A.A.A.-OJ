#pragma once
#include <filesystem>

namespace waaa {
// Publish a regular file in a private directory for a read-only sandbox bind mount.
void stage_readable(const std::filesystem::path& file, const std::filesystem::path& staged);
} // namespace waaa
