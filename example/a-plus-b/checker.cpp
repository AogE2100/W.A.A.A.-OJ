#include "csitest.hpp"

int main(int argc, char** argv) {
	return csitest::check(argc, argv, [](auto&, auto& output, auto& answer) {
		answer.skip_whitespace();
		const auto expected = answer.integer_token("sum", -2'000'000'000, 2'000'000'000);
		answer.skip_whitespace();
		answer.end();
		output.skip_whitespace();
		const auto actual = output.integer_token("sum", -2'000'000'000, 2'000'000'000);
		return actual == expected ? csitest::decision::ac()
								  : csitest::decision::wa("incorrect sum");
	});
}
