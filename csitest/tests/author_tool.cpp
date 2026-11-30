#include "csitest.hpp"
#include <numeric>
#include <list>

using namespace csitest;

int main(int argc, char** argv) {
	if (argc < 2)
		return 3;
	const std::string mode = argv[1];
	--argc;
	++argv;
	if (mode == "pattern") {
		return generate(argc, argv, [](auto& rng, auto args, auto& out) {
			if (args.size() != 1) throw std::invalid_argument("expected one pattern");
			const pattern rule(args.front());
			for (int i = 0; i < 64; ++i) {
				const auto text = rng.next(rule);
				if (!rule.matches(text)) throw std::logic_error("generated text rejected by shared pattern");
				out << text << '\n';
			}
		});
	}
	if (mode == "sample") {
		return generate(argc, argv, [](auto& rng, auto args, auto& out) {
			options opt(args);
			const auto method = opt.at<std::string>(0);
			const auto n = opt.get<std::int64_t>("n", 1);
			const auto low = opt.get<std::int64_t>("low", 0);
			const auto high = opt.get<std::int64_t>("high", 1);
			const auto bias = opt.get<int>("bias", 0);
			const auto draws = opt.get<int>("draws", 1);
			const auto sorted = opt.get<bool>("sorted", false);
			const auto label = opt.at<std::string>(1, "");
			opt.finish();
			for (int i = 0; i < draws; ++i) {
				std::vector<std::int64_t> values;
				if (method == "distinct") values = rng.distinct(n, low, high);
				else if (method == "partners") values = rng.permutation(n, low);
				else if (method == "split") values = rng.partition(n, high, low);
				else if (method == "bias") values = {rng.weighted_integer(low, high, bias)};
				else if (method == "pick") values = {rng.pick(std::list<std::int64_t>{low, high}, bias)};
				else throw std::invalid_argument("unknown operation");
				if (sorted) std::sort(values.begin(), values.end());
				out << label;
				for (auto v : values) out << ' ' << v;
				out << '\n';
			}
		});
	}
	if (mode == "unsigned") {
		return generate(argc, argv, [](auto& rng, auto args, auto& out) {
			options opt(args);
			const auto high = opt.get<std::uint64_t>("high", UINT64_MAX);
			const auto low = opt.get<std::uint64_t>("low", 0);
			const auto bias = opt.get<int>("bias", 0);
			const bool mixed = opt.get<bool>("mixed", false);
			opt.finish();
			for (int i = 0; i < 256; ++i)
				out << (mixed ? rng.integer(0, high) : rng.weighted_integer(low, high, bias)) << '\n';
		});
	}
	if (mode == "real") {
		return generate(argc, argv, [](auto& rng, auto args, auto& out) {
			options opt(args);
			const auto low = opt.get<double>("low");
			const auto high = opt.get<double>("high");
			const auto bias = opt.get<int>("bias", 0);
			opt.finish();
			out.precision(17);
			for (int i = 0; i < 128; ++i) out << rng.real(low, high, bias) << '\n';
		});
	}
	if (mode == "matches" && argc == 2) {
		const pattern rule(argv[1]);
		for (std::string text; std::getline(std::cin, text);)
			std::cout << rule.matches(text) << '\n';
		return 0;
	}
	if (mode == "generate") {
		return generate(argc, argv, [](auto& rng, auto args, auto& out) {
			if (args.size() != 1)
				throw std::runtime_error("expected one label");
			std::array<int, 8> values{};
			std::iota(values.begin(), values.end(), 1);
			rng.shuffle(values.begin(), values.end());
			out << args.front();
			for (auto v : values)
				out << ' ' << v;
			out << ' ' << rng.integer(INT64_MIN, INT64_MAX) << '\n';
		});
	}
	if (mode == "interact") {
		return interact(
			argc, argv, [](auto& data, auto& replies, auto& send, auto& answer, auto& trace) {
				const auto n = data.integer("n", 0, 100);
				send << n << std::endl;
				const auto value = replies.integer("sum", 0, 200);
				trace << value << '\n';
				return value == answer.integer("sum", 0, 200) ? decision::ac() : decision::wa("sum");
			});
	}
	if (mode == "validate") {
		return validate([](input& in) {
			const auto n = in.integer("n", 1, 8);
			in.newline();
			const auto weights =
				in.sequence(n, [](input& row, auto) { return row.real("weight", 0, 10); });
			in.newline();
			in.token("tag", "[A-Z]{2}[0-9]+", 16);
			in.newline();
			in.literal("END");
			in.optional_newline();
			in.require(!weights.empty(), "missing weights");
		});
	}
	return check(argc, argv, [&](auto&, auto& out, auto& answer) {
		if (mode == "partial") {
			return decision::points(out.integer("score", 0, 100) * 0.25, "credit");
		}
		return compare(mode, out, answer);
	});
}
