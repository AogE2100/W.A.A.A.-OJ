#pragma once

#include <filesystem>
#include <map>
#include <string>
#include <vector>

namespace waaa {
namespace fs = std::filesystem;

struct Limits {
	double cpu;
	double wall;
	int memory_mib;
	int output_kib;
	int processes;
};

struct Execution {
	std::string status;
	std::string message;
	int exit_code = -1;
	int signal = 0;
	double cpu = 0;
	double wall = 0;
	long memory_kib = 0;
};

class Box {
public:
	explicit Box(fs::path log_directory);
	~Box();
	Box(const Box&) = delete;
	Box& operator=(const Box&) = delete;
	fs::path work;
	fs::path readonly_data;
	bool observe_validator = false;
	bool polygon_reports = false;
	std::string testset;
	std::string group;
	Execution run(const std::vector<std::string>& command, Limits limits, const fs::path& input,
				  const fs::path& output, const fs::path& error, int input_fd = -1, int output_fd = -1,
				  const std::vector<int>& extra_fds = {});

private:
	std::vector<std::string> arguments() const;
	fs::path logs;
	int id = -1;
	int lock = -1;
	bool initialized = false;
};
} // namespace waaa
