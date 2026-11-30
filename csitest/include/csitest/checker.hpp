#pragma once

#include "validator.hpp"
#include <fstream>
#include <iomanip>

namespace csitest {

enum class verdict { accepted = 0, wrong = 1, presentation = 2, failure = 3, partial = 7 };

struct decision {
	verdict status;
	std::string message;
	double score = 0;

	static decision ac(std::string message = {}) {
		return {verdict::accepted, std::move(message)};
	}
	static decision wa(std::string message) {
		return {verdict::wrong, std::move(message)};
	}
	static decision pe(std::string message) {
		return {verdict::presentation, std::move(message)};
	}
	static decision fail(std::string message) {
		return {verdict::failure, std::move(message)};
	}
	static decision points(double value, std::string message = {}) {
		if (!std::isfinite(value) || value < 0)
			throw std::invalid_argument("invalid partial score");
		return {verdict::partial, std::move(message), value};
	}
};

namespace detail {
inline input judging_stream(std::istream& source, bool contestant = false) {
	input stream(source, contestant);
	stream.allow_crlf();
	return stream;
}

inline std::ifstream open_input(const char* path) {
	std::ifstream file(path, std::ios::binary);
	if (!file)
		throw std::runtime_error(std::string("cannot open ") + path);
	return file;
}

template <class Judge> int run_tool(int argc, char** argv, Judge judge) {
	if (argc < 4 || argc > 5) {
		std::cerr << "expected input, output, answer and optional report path\n";
		return 3;
	}
	try {
		decision result = [&]() -> decision {
			try {
				return judge();
			} catch (const invalid_input& e) {
				return e.contestant ? decision::pe(e.what()) : decision::fail(e.what());
			}
		}();
		std::ofstream report;
		if (argc == 5) {
			report.exceptions(std::ios::badbit | std::ios::failbit);
			report.open(argv[4]);
		}
		std::ostream& stream = argc == 5 ? static_cast<std::ostream&>(report) : std::cerr;
		stream.imbue(std::locale::classic());
		if (result.status == verdict::partial)
			stream << std::setprecision(std::numeric_limits<double>::max_digits10) << result.score
				   << ' ';
		stream << result.message << '\n';
		if (report.is_open())
			report.close();
		return static_cast<int>(result.status);
	} catch (const std::exception& e) {
		std::cerr << "judge error: " << e.what() << '\n';
		return 3;
	}
}
} // namespace detail

template <class Judge> int check(int argc, char** argv, Judge judge) {
	return detail::run_tool(argc, argv, [&] {
		auto problem = detail::open_input(argv[1]);
		auto player = detail::open_input(argv[2]);
		auto answer = detail::open_input(argv[3]);
		auto data = detail::judging_stream(problem), output = detail::judging_stream(player, true),
			 expected = detail::judging_stream(answer);
		auto result = judge(data, output, expected);
		if (result.status == verdict::accepted || result.status == verdict::partial) {
			output.skip_whitespace();
			output.end();
		}
		return result;
	});
}

} // namespace csitest
