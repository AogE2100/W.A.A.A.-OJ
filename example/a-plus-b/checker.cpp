#include "csitest.hpp"

int main(int argc, char** argv) {
	return csitest::check(argc, argv, [](auto&, auto& output, auto& answer) {
		answer.skip_whitespace();
		const auto expected = answer.integer("sum", -2'000'000'000, 2'000'000'000);
		output.skip_whitespace();
		const auto actual = output.integer("sum", -2'000'000'000, 2'000'000'000);
		return actual == expected ? csitest::decision::ac()
								  : csitest::decision::wa("incorrect sum");
	});
}
