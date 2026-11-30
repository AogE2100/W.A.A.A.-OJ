#include "csitest.hpp"

int main(int argc, char** argv) {
	return csitest::generate(argc, argv, [](auto& rng, auto args, auto& out) {
		if (!args.empty())
			throw std::invalid_argument("A+B takes only a seed");
		out << rng.integer(-100, 100) << ' ' << rng.integer(-100, 100) << '\n';
	});
}
