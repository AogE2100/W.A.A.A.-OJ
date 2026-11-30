#include "csitest/builtin.hpp"

int main(int argc, char** argv) {
	if (argc != 5 && argc != 6) {
		std::cerr << "usage: csitest-check <kind> <input> <output> <answer> [report]\n";
		return static_cast<int>(csitest::verdict::failure);
	}
	return csitest::check_builtin(argc - 1, argv + 1, argv[1]);
}
