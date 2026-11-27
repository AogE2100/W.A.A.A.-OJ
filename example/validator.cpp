#include <iostream>
int main() {
	long long n;
	char extra;
	if (!(std::cin >> n) || n < 0 || n > 100000 || std::cin >> extra) {
		std::cerr << "Expected one integer in [0, 100000]";
		return 1;
	}
}
