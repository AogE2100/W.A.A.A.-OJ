#pragma once

#include "checker.hpp"

namespace csitest {

// The transcript becomes the input to the final checker. Player I/O is live.
template <class Judge> int interact(int argc, char** argv, Judge judge) {
	return detail::run_tool(argc, argv, [&] {
		auto problem = detail::open_input(argv[1]);
		auto answer = detail::open_input(argv[3]);
		std::ofstream transcript;
		transcript.exceptions(std::ios::badbit | std::ios::failbit);
		transcript.open(argv[2], std::ios::binary);
		auto data = detail::judging_stream(problem), replies = detail::judging_stream(std::cin, true),
			 expected = detail::judging_stream(answer);
		auto result = judge(data, replies, std::cout, expected, transcript);
		transcript.close();
		return result;
	});
}

} // namespace csitest
