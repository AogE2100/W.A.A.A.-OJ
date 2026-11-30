#include "csitest.hpp"

int main() {
	return csitest::validate([](csitest::input& in) {
		constexpr int limit = 1'000'000'000;
		in.integer("a", -limit, limit);
		in.space();
		in.integer("b", -limit, limit);
		in.optional_newline();
	});
}
