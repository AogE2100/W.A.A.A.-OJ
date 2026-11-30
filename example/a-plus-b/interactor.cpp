#include "csitest.hpp"

int main(int argc, char** argv) {
	return csitest::interact(
		argc, argv, [](auto& data, auto& replies, auto& send, auto&, auto& transcript) {
			const auto a = data.integer("a", -1'000'000'000, 1'000'000'000);
			data.space();
			const auto b = data.integer("b", -1'000'000'000, 1'000'000'000);
			send << a << ' ' << b << std::endl;
			transcript << replies.integer("sum", -2'000'000'000, 2'000'000'000) << '\n';
			return csitest::decision::ac();
		});
}
