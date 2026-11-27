#include <iostream>
#include <random>
#include <string>
int main(int argc, char** argv) {
	if (argc != 3) return 1;
	int upper = std::stoi(argv[1]);
	if (upper < 0 || upper > 100000) return 1;
	std::mt19937 rng(std::stoul(argv[2]));
	std::cout << rng() % (upper + 1) << '\n';
}
