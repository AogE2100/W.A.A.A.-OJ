#pragma once

#include "context.hpp"
#include "pattern.hpp"
#include "options.hpp"
#include <algorithm>
#include <bit>
#include <charconv>
#include <cmath>
#include <concepts>
#include <cstdint>
#include <fstream>
#include <iostream>
#include <iterator>
#include <limits>
#include <random>
#include <ranges>
#include <span>
#include <stdexcept>
#include <string_view>
#include <unordered_map>
#include <vector>

namespace csitest {

namespace detail {
template<class Low, class High>
concept wide_unsigned_interval = std::integral<Low> && std::integral<High> &&
	(std::numeric_limits<Low>::digits == 64 || std::numeric_limits<High>::digits == 64);
}

class random {
public:
	explicit random(std::uint64_t seed) : engine_(seed) {}

	std::int64_t integer(std::int64_t low, std::int64_t high) {
		if (low > high)
			throw std::invalid_argument("invalid random interval");
		const auto last = std::uint64_t(high) - std::uint64_t(low);
		return add_offset(low, offset(last));
	}

	template<class Low, class High> requires detail::wide_unsigned_interval<Low, High>
	std::uint64_t integer(Low low, High high) {
		return weighted_integer(low, high, 0);
	}

	std::string next(const pattern& rule) {
		if (rule.unbounded) throw std::invalid_argument("pattern: unbounded repetition: use {min,max}");
		if (rule.root.maximum > pattern::output_limit)
			throw std::invalid_argument("pattern: maximum generated length exceeds 32 MiB");
		std::string out;
		rule.root.emit(*this, out);
		return out;
	}

	std::string next(std::string_view rule) {
		return next(pattern(rule));
	}

	double unit() {
		return static_cast<double>(engine_() >> 11) * 0x1p-53;
	}

	template <std::random_access_iterator Iterator> void shuffle(Iterator first, Iterator last) {
		for (auto count = last - first; count > 1; --count)
			std::iter_swap(first + count - 1, first + integer(0, count - 1));
	}

	// bias > 0 favors large values, bias < 0 favors small values.
	std::int64_t weighted_integer(std::int64_t low, std::int64_t high, int bias) {
		if (low > high) throw std::invalid_argument("invalid weighted integer interval");
		const auto last = std::uint64_t(high) - std::uint64_t(low);
		return add_offset(low, weighted_offset(last, bias));
	}

	template<class Low, class High> requires detail::wide_unsigned_interval<Low, High>
	std::uint64_t weighted_integer(Low low, High high, int bias) {
		if (low < 0 || high < 0 || std::uint64_t(low) > std::uint64_t(high))
			throw std::invalid_argument("invalid unsigned integer interval");
		return std::uint64_t(low) + weighted_offset(std::uint64_t(high) - std::uint64_t(low), bias);
	}

	double real(double low, double high, int bias = 0) {
		if (!std::isfinite(low) || !std::isfinite(high) || low > high)
			throw std::invalid_argument("invalid real interval");
		if (low == high) return low;
		return std::min(std::lerp(low, high, static_cast<double>(skew(bias))), std::nextafter(high, low));
	}

	template <std::ranges::forward_range Range> std::ranges::range_value_t<Range> pick(Range&& items, int bias = 0) {
		const auto size = std::ranges::distance(items);
		if (size <= 0) throw std::invalid_argument("cannot choose from an empty range");
		return *std::ranges::next(std::ranges::begin(items), weighted_integer(0, size - 1, bias));
	}

	std::vector<std::int64_t> permutation(std::int64_t count, std::int64_t first = 0) {
		if (count < 0 || (count && first > INT64_MAX - (count - 1)))
			throw std::invalid_argument("invalid permutation interval");
		std::vector<std::int64_t> result(count);
		for (std::int64_t i = 0; i < count; ++i) result[i] = first + i;
		shuffle(result.begin(), result.end());
		return result;
	}

	std::vector<std::int64_t> distinct(std::int64_t count, std::int64_t low, std::int64_t high) {
		if (low > high) throw std::invalid_argument("invalid distinct interval");
		const auto indices = sample(count, std::uint64_t(high) - std::uint64_t(low));
		std::vector<std::int64_t> result;
		result.reserve(indices.size());
		for (auto index : indices) result.push_back(add_offset(low, index));
		return result;
	}

	// Uniform ordered compositions, sampled by placing separators among the spare units.
	std::vector<std::int64_t> partition(std::int64_t count, std::int64_t total, std::int64_t minimum = 1) {
		if (count == 0 && total == 0) return {};
		if (count <= 0) throw std::invalid_argument("invalid partition size");
		auto quotient = total / count;
		auto remainder = total % count;
		if (remainder < 0) { --quotient; remainder += count; }
		if (quotient < minimum) throw std::invalid_argument("total is below the partition minimum");
		if (count == 1) return {total};
		const auto delta = std::uint64_t(quotient) - std::uint64_t(minimum);
		const auto slots = static_cast<std::uint64_t>(count);
		if (delta > (UINT64_MAX - remainder) / slots)
			throw std::invalid_argument("partition range exceeds 64 bits");
		const auto spare = delta * slots + remainder;
		if (spare > std::uint64_t(INT64_MAX) - std::uint64_t(minimum) || spare > UINT64_MAX - (slots - 2))
			throw std::invalid_argument("partition range exceeds 64 bits");
		auto bars = sample(count - 1, spare + (slots - 2));
		std::sort(bars.begin(), bars.end());
		std::vector<std::int64_t> parts;
		parts.reserve(count);
		std::uint64_t previous = 0;
		for (std::size_t i = 0; i < bars.size(); ++i) {
			const auto units = bars[i] - i;
			parts.push_back(add_offset(minimum, units - previous));
			previous = units;
		}
		parts.push_back(add_offset(minimum, spare - previous));
		return parts;
	}

private:
	static std::int64_t add_offset(std::int64_t low, std::uint64_t offset) {
		return std::bit_cast<std::int64_t>(std::uint64_t(low) + offset);
	}

	std::uint64_t offset(std::uint64_t last) {
		auto value = engine_();
		const auto width = last + 1;
		if (width) {
			const auto threshold = -width % width;
			while (value < threshold) value = engine_();
			value %= width;
		}
		return value;
	}

	std::uint64_t weighted_offset(std::uint64_t last, int bias) {
		if (bias > -25 && bias < 25) {
			auto value = offset(last);
			for (int i = 0; i < std::abs(bias); ++i) {
				const auto draw = offset(last);
				value = bias > 0 ? std::max(value, draw) : std::min(value, draw);
			}
			return value;
		}
		const auto scaled = skew(bias) * (static_cast<long double>(last) + 1);
		return scaled >= 0x1p64L ? last : std::min(last, static_cast<std::uint64_t>(scaled));
	}

	long double skew(int bias) {
		const auto draw = unit();
		if (!bias) return draw;
		const auto inverse = 1 / (1 + std::abs(static_cast<long double>(bias)));
		return bias > 0 ? std::pow(draw, inverse) : -std::expm1(std::log1p(-draw) * inverse);
	}

	// Partial Fisher–Yates. Store only swapped entries even for the entire int64 domain.
	std::vector<std::uint64_t> sample(std::int64_t count, std::uint64_t last) {
		if (count < 0 || (count && static_cast<std::uint64_t>(count - 1) > last))
			throw std::invalid_argument("sample size exceeds the interval");
		std::unordered_map<std::uint64_t, std::uint64_t> moved;
		auto at = [&](std::uint64_t i) {
			auto found = moved.find(i);
			return found == moved.end() ? i : found->second;
		};
		std::vector<std::uint64_t> result;
		result.reserve(count);
		for (std::int64_t i = 0; i < count; ++i) {
			const auto end = last - i;
			const auto chosen = offset(end);
			result.push_back(at(chosen));
			if (chosen != end) moved[chosen] = at(end);
			moved.erase(end);
		}
		return result;
	}

	std::mt19937_64 engine_;
};

// Numbered files are collected in target-list order by the workbench.
template <class Write> void write_test(unsigned index, Write write) {
	if (!index) throw std::invalid_argument("test file numbers start at one");
	std::ofstream file;
	file.exceptions(std::ios::badbit | std::ios::failbit);
	file.open(std::to_string(index), std::ios::binary);
	write(file);
	file.close();
}

template <class Generate> int generate(int argc, char** argv, Generate build) {
	try {
		if (argc < 2)
			throw std::invalid_argument("missing seed");
		std::string_view seed(argv[argc - 1]);
		std::int64_t value{};
		const auto end = seed.data() + seed.size();
		const auto parsed = std::from_chars(seed.data(), end, value);
		if (parsed.ec != std::errc{} || parsed.ptr != end)
			throw std::invalid_argument("invalid seed");
		std::vector<std::string_view> args(argv + 1, argv + argc - 1);
		random rng(static_cast<std::uint64_t>(value));
		build(rng, std::span<const std::string_view>(args), std::cout);
		std::cout.flush();
		if (!std::cout)
			throw std::runtime_error("generator output failed");
		return 0;
	} catch (const std::exception& e) {
		std::cerr << e.what() << '\n';
		return 1;
	}
}

} // namespace csitest
