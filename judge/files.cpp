#include "files.hpp"
#include <algorithm>
#include <array>
#include <cerrno>
#include <fcntl.h>
#include <linux/fs.h>
#include <sys/ioctl.h>
#include <system_error>
#include <unistd.h>

namespace waaa {
namespace fs = std::filesystem;
namespace {
struct Descriptor {
	int fd;
	Descriptor(const fs::path& file, int flags)
		: fd(open(file.c_str(), flags | O_CLOEXEC | O_NOFOLLOW, 0600)) {
		if (fd < 0)
			throw std::system_error(errno, std::generic_category(), "open input data");
	}
	~Descriptor() {
		close(fd);
	}
};
} // namespace
void stage_readable(const fs::path& file, const fs::path& staged) {
	auto status = fs::symlink_status(file);
	if (!fs::is_regular_file(status))
		throw std::runtime_error("expected regular judge data file");
	if ((status.permissions() & fs::perms::others_read) != fs::perms::none) {
		std::error_code ec;
		fs::create_hard_link(file, staged, ec);
		if (!ec)
			return;
	}
	Descriptor src(file, O_RDONLY), dst(staged, O_CREAT | O_EXCL | O_WRONLY);
	if (ioctl(dst.fd, FICLONE, src.fd) < 0) {
		const off_t size = fs::file_size(file);
		std::array<char, 1 << 16> data;
		for (off_t offset = 0; offset < size;) {
			off_t first = lseek(src.fd, offset, SEEK_DATA);
			if (first < 0 && errno == ENXIO)
				break;
			if (first < 0 && errno != EINVAL)
				throw std::system_error(errno, std::generic_category(), "locate data");
			off_t end = first < 0 ? size : lseek(src.fd, first, SEEK_HOLE);
			if (end < 0)
				throw std::system_error(errno, std::generic_category(), "locate hole");
			if (first >= 0)
				offset = first;
			while (offset < end) {
				auto n = pread(src.fd, data.data(), std::min<off_t>(end - offset, data.size()), offset);
				if (n < 0 && errno == EINTR)
					continue;
				if (n <= 0)
					throw std::runtime_error("cannot read judge data");
				for (ssize_t i = 0; i < n;) {
					auto count = pwrite(dst.fd, data.data() + i, n - i, offset + i);
					if (count < 0 && errno == EINTR)
						continue;
					if (count <= 0)
						throw std::runtime_error("cannot write judge data");
					i += count;
				}
				offset += n;
			}
		}
		if (ftruncate(dst.fd, size))
			throw std::system_error(errno, std::generic_category(), "size judge file");
	}
	fs::permissions(staged, fs::perms::owner_read | fs::perms::group_read | fs::perms::others_read);
}
} // namespace waaa
