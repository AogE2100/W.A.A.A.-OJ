#pragma once
#include <filesystem>
#include <nlohmann/json.hpp>

// Manifest paths are supplied by the trusted queue consumer, never by contestants.
nlohmann::json judge(const nlohmann::json& request, const std::filesystem::path& results);

nlohmann::json evaluate_site_job(const std::string& kind, nlohmann::json draft,
								 const nlohmann::json& payload, const std::filesystem::path& root,
								 const std::filesystem::path& vendor, nlohmann::json& verified);
