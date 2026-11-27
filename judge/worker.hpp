#pragma once
#include <filesystem>
int run_worker(const std::filesystem::path& home, const std::filesystem::path& vendor, bool once);
