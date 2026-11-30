#include "csitest.hpp"

int main(int argc, char** argv) {
	return csitest::generate(argc, argv, [](auto& rng, auto args, auto& out) {
		if (args.size() != 1)
			throw std::invalid_argument("expected the upper bound");
		const auto upper = args.front();
		int limit{};
		const auto result = std::from_chars(upper.data(), upper.data() + upper.size(), limit);
		if (result.ec != std::errc{} || result.ptr != upper.data() + upper.size() || limit < 0 ||
			limit > 100000)
			throw std::invalid_argument("upper bound must be an integer in [0, 100000]");
		out << rng.integer(0, limit) << '\n';
	});
}
