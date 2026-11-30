#include "isolate.hpp"

#include <cerrno>
#include <cmath>
#include <cstdlib>
#include <fcntl.h>
#include <fstream>
#include <signal.h>
#include <spawn.h>
#include <stdexcept>
#include <sys/file.h>
#include <sys/stat.h>
#include <sys/wait.h>
#include <system_error>
#include <unistd.h>

extern char** environ;

namespace waaa {

static int invoke(std::vector<std::string> args, const fs::path& input, const fs::path& output,
				  const fs::path& error, int input_fd = -1, int output_fd = -1,
				  const std::vector<int>& extra_fds = {}) {
	std::vector<char*> argv;
	for (auto& arg : args)
		argv.push_back(arg.data());
	argv.push_back(nullptr);
	posix_spawn_file_actions_t actions;
	int rc = posix_spawn_file_actions_init(&actions);
	if (rc)
		throw std::system_error(rc, std::generic_category(), "spawn setup");
	const fs::path streams[] = {input, output, error};
	const int descriptors[] = {input_fd, output_fd, -1};
	for (int fd = 0; fd < 3 && !rc; ++fd) {
		if (descriptors[fd] >= 0)
			rc = posix_spawn_file_actions_adddup2(&actions, descriptors[fd], fd);
		else
			rc = posix_spawn_file_actions_addopen(
				&actions, fd, streams[fd].c_str(),
				(fd ? O_CREAT | O_WRONLY | O_TRUNC : O_RDONLY) | O_NOFOLLOW, 0600);
	}
	// Stage source descriptors above the target range before remapping manager channels.
	std::vector<int> staged;
	for (int fd : extra_fds) {
		if (rc)
			break;
		int copy = fcntl(fd, F_DUPFD_CLOEXEC, 3 + static_cast<int>(extra_fds.size()));
		if (copy < 0)
			rc = errno;
		else
			staged.push_back(copy);
	}
	for (size_t i = 0; !rc && i < staged.size(); ++i)
		rc = posix_spawn_file_actions_adddup2(&actions, staged[i], 3 + i);
	if (!rc)
		rc = posix_spawn_file_actions_addclosefrom_np(&actions, 3 + staged.size());
	pid_t pid;
	if (!rc)
		rc = posix_spawnp(&pid, argv[0], &actions, nullptr, argv.data(), environ);
	posix_spawn_file_actions_destroy(&actions);
	for (int copy : staged)
		close(copy);
	if (rc)
		throw std::system_error(rc, std::generic_category(), "launch isolate");
	int status;
	while (waitpid(pid, &status, 0) < 0) {
		if (errno != EINTR)
			throw std::system_error(errno, std::generic_category(), "waitpid");
	}
	return WIFEXITED(status) ? WEXITSTATUS(status) : -1;
}

std::vector<std::string> Box::arguments() const {
	return {"isolate", "--cg", "--box-id=" + std::to_string(id)};
}

Box::Box(fs::path log_directory) : logs(std::move(log_directory)) {
	fs::create_directories(logs);
	const auto slots = fs::temp_directory_path() / ("waaa-boxes-" + std::to_string(getuid()));
	if (mkdir(slots.c_str(), 0700) != 0 && errno != EEXIST)
		throw std::system_error(errno, std::generic_category(), "create box lock directory");
	struct stat info {};
	if (lstat(slots.c_str(), &info) || !S_ISDIR(info.st_mode) || info.st_uid != getuid() ||
		(info.st_mode & 0077))
		throw std::runtime_error("unsafe box lock directory");
	for (id = 0; id < 1000; ++id) {
		lock = open((slots / std::to_string(id)).c_str(), O_CREAT | O_RDONLY | O_CLOEXEC | O_NOFOLLOW,
					0600);
		if (lock < 0)
			throw std::system_error(errno, std::generic_category(), "open box lock");
		if (flock(lock, LOCK_EX | LOCK_NB) == 0)
			break;
		int failure = errno;
		close(lock);
		lock = -1;
		if (failure != EWOULDBLOCK)
			throw std::system_error(failure, std::generic_category(), "lock box");
	}
	if (lock < 0)
		throw std::runtime_error("all isolate slots busy");
	try {
		auto args = arguments();
		if (const char* quota = std::getenv("OJ_BOX_QUOTA"))
			args.push_back(std::string("--quota=") + quota);
		// An isolate process can briefly outlive a killed worker and still hold this box.
		args.push_back("--wait");
		args.push_back("--init");
		if (invoke(args, "/dev/null", logs / "init.out", logs / "init.err"))
			throw std::runtime_error("isolate init failed; see " + (logs / "init.err").string());
		initialized = true;
		std::ifstream init(logs / "init.out");
		std::string path;
		std::getline(init, path);
		work = fs::path(path) / "box";
		if (!fs::path(path).is_absolute() || !fs::is_directory(work))
			throw std::runtime_error("isolate did not return a box directory");
	} catch (...) {
		if (initialized) {
			auto args = arguments();
			args.push_back("--cleanup");
			invoke(args, "/dev/null", logs / "cleanup.out", logs / "cleanup.err");
		}
		close(lock);
		throw;
	}
}

Box::~Box() {
	try {
		auto args = arguments();
		args.push_back("--cleanup");
		invoke(args, "/dev/null", logs / "cleanup.out", logs / "cleanup.err");
	} catch (...) {
		// A future --init resets the box after an interrupted invocation.
	}
	close(lock);
}

Execution Box::run(const std::vector<std::string>& command, Limits limits, const fs::path& input,
				   const fs::path& output, const fs::path& error, int input_fd, int output_fd,
				   const std::vector<int>& extra_fds) {
	if (!std::isfinite(limits.cpu) || !std::isfinite(limits.wall) || limits.cpu <= 0 ||
		limits.wall <= 0 || limits.memory_mib <= 0 || limits.memory_mib > 65536 ||
		limits.output_kib <= 0 || limits.processes <= 0 || command.empty())
		throw std::invalid_argument("invalid execution limits or command");

	const fs::path meta = fs::absolute(logs / "meta");
	fs::remove(meta);
	auto args = arguments();
	if (!group.empty()) args.push_back("--env=CATSILICIDE_GROUP=" + group);
	if (!testset.empty()) args.push_back("--env=CATSILICIDE_TESTSET=" + testset);
	if (polygon_reports) args.push_back("--env=CATSILICIDE_POLYGON_REPORTS=1");
	if (observe_validator) args.push_back("--env=CATSILICIDE_OBSERVE=1");
	if (!readonly_data.empty())
		args.push_back("--dir=/data=" + fs::absolute(readonly_data).string() + ":noexec");
	if (!extra_fds.empty()) {
		args.push_back("--inherit-fds");
		args.push_back("--env=WAAA_ROLES=" + std::to_string(1 + extra_fds.size() / 2));
	}
	args.insert(args.end(),
				{"--silent", "--time=" + std::to_string(limits.cpu),
				 "--wall-time=" + std::to_string(limits.wall),
				 "--cg-mem=" + std::to_string(1024 * limits.memory_mib),
				 "--processes=" + std::to_string(limits.processes),
				 "--fsize=" + std::to_string(limits.output_kib), "--env=PATH=/usr/bin:/bin",
				 "--env=HOME=/box", "--env=LANG=C.UTF-8", "--dir=/etc/alternatives",
				 "--dir=/etc/java-17-openjdk:maybe", "--dir=/etc/java-21-openjdk:maybe", "--meta=" + meta.string(), "--run", "--"});
	args.insert(args.end(), command.begin(), command.end());
	int rc = invoke(args, input, output, error, input_fd, output_fd, extra_fds);
	std::map<std::string, std::string> values;
	std::ifstream metadata(meta);
	std::string line;
	while (std::getline(metadata, line)) {
		auto colon = line.find(':');
		if (colon != std::string::npos)
			values[line.substr(0, colon)] = line.substr(colon + 1);
	}
	Execution result;
	result.message = values["message"];
	if (values.count("exitcode"))
		result.exit_code = std::stoi(values["exitcode"]);
	if (values.count("exitsig"))
		result.signal = std::stoi(values["exitsig"]);
	if (values.count("time"))
		result.cpu = std::stod(values["time"]);
	if (values.count("time-wall"))
		result.wall = std::stod(values["time-wall"]);
	if (values.count("cg-mem"))
		result.memory_kib = std::stol(values["cg-mem"]);
	const auto status = values["status"];
	if ((rc != 0 && rc != 1) || status == "XX" || !values.count("time"))
		result.status = "JE";
	else if (values.count("cg-oom-killed"))
		result.status = "MLE";
	else if (status == "TO")
		result.status = "TLE";
	else if (result.signal == SIGXFSZ ||
			 (output_fd >= 0 ? 0 : fs::file_size(output)) + fs::file_size(error) >
				 static_cast<uintmax_t>(limits.output_kib) * 1024)
		result.status = "OLE";
	else if (!status.empty() || rc != 0 || result.exit_code > 0)
		result.status = "RE";
	else
		result.status = "OK";
	return result;
}
} // namespace waaa
