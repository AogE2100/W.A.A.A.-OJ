#include "dialogue.hpp"
#include <array>
#include <cerrno>
#include <fcntl.h>
#include <fstream>
#include <future>
#include <memory>
#include <signal.h>
#include <system_error>
#include <unistd.h>

namespace waaa {
namespace {
class Pipe {
	int ends[2];

public:
	Pipe() {
		if (pipe2(ends, O_CLOEXEC))
			throw std::system_error(errno, std::generic_category(), "pipe");
	}
	~Pipe() {
		close_end(0);
		close_end(1);
	}
	Pipe(const Pipe&) = delete;
	int operator[](int index) const {
		return ends[index];
	}
	void close_end(int index) {
		if (ends[index] >= 0)
			close(ends[index]);
		ends[index] = -1;
	}
};
class Direction {
public:
	Pipe from, to;
	bool relay(const fs::path& transcript, uintmax_t limit) {
		sigset_t blocked;
		sigemptyset(&blocked);
		sigaddset(&blocked, SIGPIPE);
		pthread_sigmask(SIG_BLOCK, &blocked, nullptr);
		try {
			std::ofstream out(transcript, std::ios::binary);
			out.exceptions(std::ios::failbit | std::ios::badbit);
			std::array<char, 16384> buffer;
			uintmax_t bytes = 0;
			for (;;) {
				ssize_t n = read(from[0], buffer.data(), buffer.size());
				if (n < 0 && errno == EINTR)
					continue;
				if (n < 0)
					throw std::system_error(errno, std::generic_category(), "read dialogue");
				if (n == 0)
					break;
				const auto keep = std::min<uintmax_t>(n, limit - bytes);
				out.write(buffer.data(), keep);
				bytes += keep;
				if (keep != static_cast<uintmax_t>(n)) {
					from.close_end(0);
					to.close_end(1);
					return true;
				}
				for (ssize_t sent = 0; to[1] >= 0 && sent < n;) {
					auto amount = write(to[1], buffer.data() + sent, n - sent);
					if (amount < 0 && errno == EINTR)
						continue;
					if (amount < 0 && errno == EPIPE) {
						to.close_end(1);
						break;
					}
					if (amount < 0)
						throw std::system_error(errno, std::generic_category(), "write dialogue");
					sent += amount;
				}
			}
			to.close_end(1);
			return false;
		} catch (...) {
			from.close_end(0);
			to.close_end(1);
			throw;
		}
	}
};
} // namespace
Dialogue converse(const std::vector<Box*>& contestants,
				  const std::vector<std::vector<std::string>>& commands, Limits limits, Box& interactor,
				  const std::vector<std::string>& manager_command, const fs::path& root) {
	struct Channel {
		Direction replies, queries;
	};
	std::vector<std::unique_ptr<Channel>> channels;
	for (size_t i = 0; i < contestants.size(); ++i)
		channels.push_back(std::make_unique<Channel>());
	std::vector<std::future<Execution>> users;
	std::vector<std::future<bool>> replies, queries;
	std::vector<int> extra;
	for (size_t i = 0; i < channels.size(); ++i) {
		auto& ch = *channels[i];
		auto dir = i ? root / ("role-" + std::to_string(i)) : root;
		if (i) {
			extra.push_back(ch.replies.to[0]);
			extra.push_back(ch.queries.from[1]);
		}
		users.push_back(std::async(std::launch::async, [&, i, dir] {
			auto& c = *channels[i];
			try {
				auto r = contestants[i]->run(commands[i], limits, "/dev/null", "/dev/null",
											 dir / "run/stderr", c.queries.to[0], c.replies.from[1]);
				c.queries.to.close_end(0);
				c.replies.from.close_end(1);
				return r;
			} catch (...) {
				c.queries.to.close_end(0);
				c.replies.from.close_end(1);
				throw;
			}
		}));
	}
	auto close_manager = [&] {
		for (auto& ch : channels) {
			ch->replies.to.close_end(0);
			ch->queries.from.close_end(1);
		}
	};
	auto manager = std::async(std::launch::async, [&] {
		auto& first = *channels.front();
		try {
			auto r = interactor.run(manager_command, {10, limits.wall + 2, 256, limits.output_kib, 32},
									"/dev/null", "/dev/null", root / "interactor/stderr",
									first.replies.to[0], first.queries.from[1], extra);
			close_manager();
			return r;
		} catch (...) {
			close_manager();
			throw;
		}
	});
	for (size_t i = 0; i < channels.size(); ++i) {
		auto dir = i ? root / ("role-" + std::to_string(i)) : root;
		auto bytes = static_cast<uintmax_t>(limits.output_kib) * 1024;
		replies.push_back(std::async(std::launch::async, [&, i, dir, bytes] {
			return channels[i]->replies.relay(dir / "contestant.stdout", bytes);
		}));
		queries.push_back(std::async(std::launch::async, [&, i, dir, bytes] {
			return channels[i]->queries.relay(dir / "interactor.stdout", bytes);
		}));
	}
	Dialogue result;
	result.interactor = manager.get();
	result.interactor_overflow = false;
	for (size_t i = 0; i < channels.size(); ++i) {
		result.contestants.push_back(users[i].get());
		result.contestant_overflow.push_back(replies[i].get());
		if (queries[i].get())
			result.interactor_overflow = true;
	}
	return result;
}
} // namespace waaa
