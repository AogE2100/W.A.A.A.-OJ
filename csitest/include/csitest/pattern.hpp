#pragma once

#include <algorithm>
#include <array>
#include <bitset>
#include <charconv>
#include <cstddef>
#include <limits>
#include <stdexcept>
#include <string>
#include <string_view>
#include <utility>
#include <vector>

namespace csitest {

// Generation and whole-string matching share this parsed byte grammar.
class pattern {
	friend class random;
	static constexpr std::size_t output_limit = 32U << 20;
	static constexpr auto unlimited = std::numeric_limits<std::size_t>::max();
	enum class kind { alphabet, sequence, choice };

	struct node {
		kind type;
		std::string letters;
		std::bitset<256> accepts;
		bool empty_body = false;
		std::vector<node> children;
		std::size_t low = 1, high = 1, maximum = 0;

		explicit node(kind type) : type(type) {}

		template <class Random> void emit(Random& rng, std::string& out) const {
			if (!maximum) return;
			const auto count = low == high ? low : static_cast<std::size_t>(rng.integer(low, high));
			for (std::size_t i = 0; i < count; ++i) {
				switch (type) {
				case kind::alphabet:
					out += letters.size() == 1 ? letters[0] : letters[rng.integer(0, letters.size() - 1)];
					break;
				case kind::choice:
					children[rng.integer(0, children.size() - 1)].emit(rng, out);
					break;
				case kind::sequence:
					for (const auto& child : children) child.emit(rng, out);
					break;
				}
			}
		}
	};

	// Each inclusive interval contains reachable byte offsets. Ranges keep a rule such
	// as [a-z]+ compact even when it matches millions of different prefix lengths.
	using span = std::pair<std::size_t, std::size_t>;
	using offsets = std::vector<span>;

	static void append(offsets& out, std::size_t first, std::size_t last) {
		if (!out.empty() && first <= out.back().second + 1)
			out.back().second = std::max(out.back().second, last);
		else out.emplace_back(first, last);
	}

	static offsets merged(offsets ranges) {
		std::sort(ranges.begin(), ranges.end());
		offsets result;
		for (auto [a,b] : ranges) append(result, a, b);
		return result;
	}

	static offsets match_letters(const node& n, std::string_view text, const offsets& starts) {
		offsets ends;
		const auto minimum = std::max<std::size_t>(1, n.low);
		if (n.high) {
			std::size_t checked = 0;
			for (auto [first,last] : starts) {
				while (first <= last && first < text.size()) {
					auto limit = last + std::min(n.high, text.size() - last);
					auto stop = std::max(first, checked);
					while (stop < limit && n.accepts[static_cast<unsigned char>(text[stop])]) ++stop;
					checked = stop;
					if (stop - first >= minimum)
						append(ends, first + minimum, stop);
					// After a mismatch, the next possible start is the following byte.
					first = stop + 1;
				}
			}
		}
		if (n.low) return ends;
		ends.insert(ends.end(), starts.begin(), starts.end());
		return merged(std::move(ends));
	}

	static offsets match_body(const node& n, std::string_view text, const offsets& starts) {
		if (n.type == kind::sequence) {
			auto current = starts;
			for (const auto& child : n.children) {
				current = match(child, text, current);
				if (current.empty()) break;
			}
			return current;
		}
		offsets ends;
		for (const auto& child : n.children) {
			auto branch = match(child, text, starts);
			ends.insert(ends.end(), branch.begin(), branch.end());
		}
		return merged(std::move(ends));
	}

	static offsets match(const node& n, std::string_view text, const offsets& starts) {
		if (!n.maximum || starts.empty()) return starts;
		if (n.type == kind::alphabet) return match_letters(n, text, starts);
		// Empty iterations can always pad a nullable group to its required count.
		const auto required = n.empty_body ? 0 : n.low;
		if (required > text.size() - starts.front().first) return {};
		auto current = starts;
		for (std::size_t i = 0; i < required && !current.empty(); ++i)
			current = match_body(n, text, current);
		if (required == n.high || current.empty()) return current;
		auto accepted = current;
		if (n.high - required == 1) {
			auto one = match_body(n, text, current);
			accepted.insert(accepted.end(), one.begin(), one.end());
			return merged(std::move(accepted));
		}
		// Explore optional iterations breadth-first. The first visit to an offset
		// has the largest remaining repetition budget, including for nullable loops.
		const auto base = current.front().first;
		std::vector<bool> seen;
		auto unseen = [&](const offsets& candidates) {
			offsets fresh;
			for (auto [a,b] : candidates) {
				if (b - base >= seen.size()) seen.resize(b - base + 1);
				for (auto pos = a; pos <= b; ++pos) {
					if (!seen[pos - base]) {
						seen[pos - base] = true;
						append(fresh, pos, pos);
					}
				}
			}
			return fresh;
		};
		unseen(current);
		for (std::size_t i = required; i < n.high && !current.empty(); ++i) {
			current = unseen(match_body(n, text, current));
			accepted.insert(accepted.end(), current.begin(), current.end());
		}
		return merged(std::move(accepted));
	}

	class parser {
		std::string source;
		std::size_t pos = 0;

		[[noreturn]] void error(const char* reason) const {
			throw std::invalid_argument("pattern at byte " + std::to_string(pos + 1) + ": " + reason);
		}
		bool at(char c) const { return pos < source.size() && source[pos] == c; }
		bool consume(char c) {
			if (!at(c)) return false;
			++pos;
			return true;
		}
		unsigned char literal() {
			consume('\\');
			if (pos == source.size()) error("expected a literal byte");
			return static_cast<unsigned char>(source[pos++]);
		}
		std::string alphabet() {
			const bool negate = consume('^');
			std::string letters;
			while (pos < source.size() && !at(']')) {
				const unsigned first = literal();
				unsigned last = first;
				if (at('-') && pos + 1 < source.size() && source[pos + 1] != ']') {
					++pos;
					last = literal();
					if (first > last) error("descending character range");
				}
				for (unsigned c = first; c <= last; ++c) letters += static_cast<char>(c);
			}
			if (!consume(']') || letters.empty()) error("empty or unterminated character class");
			if (negate) {
				std::array<bool, 256> excluded{};
				for (unsigned char c : letters) excluded[c] = true;
				letters.clear();
				// Upstream testlib's negated alphabet consists of byte values 0 through 254.
				for (unsigned c = 0; c < 255; ++c)
					if (!excluded[c]) letters += static_cast<char>(c);
				if (letters.empty()) error("negated character class has no available byte");
			}
			return letters;
		}
		std::size_t count() {
			std::size_t value{};
			const auto end = source.data() + source.size();
			auto parsed = std::from_chars(source.data() + pos, end, value);
			if (parsed.ec != std::errc{}) error("expected a finite nonnegative repetition count");
			pos = static_cast<std::size_t>(parsed.ptr - source.data());
			return value;
		}
		node atom(unsigned depth) {
			node result(kind::alphabet);
			if (consume('(')) {
				if (depth == 64) error("groups nested too deeply");
				result = expression(depth + 1);
				if (!consume(')')) error("unclosed group");
			} else {
				if (consume('[')) result.letters = alphabet();
				else {
					if (std::string_view("]{}*+?").find(source[pos]) != std::string_view::npos)
						error("unexpected metacharacter");
					result.letters += static_cast<char>(literal());
				}
				for (unsigned char c : result.letters) result.accepts.set(c);
				result.maximum = 1;
			}
			if (consume('?')) result.low = 0;
			else if (consume('{')) {
				result.low = count();
				result.high = consume(',') ? count() : result.low;
				if (!consume('}') || result.low > result.high) error("invalid repetition bounds");
			} else if (at('*') || at('+')) {
				result.low = at('+') ? 1 : 0;
				result.high = unlimited;
				unbounded = true;
				++pos;
			}
			if (result.high && result.maximum > output_limit / result.high)
				result.maximum = output_limit + 1;
			else result.maximum *= result.high;
			return result;
		}
		node sequence(unsigned depth) {
			node result(kind::sequence);
			result.empty_body = true;
			while (pos < source.size() && !at(')') && !at('|')) {
				auto child = atom(depth);
				result.maximum = std::min(output_limit + 1, result.maximum + child.maximum);
				result.empty_body &= !child.low || child.empty_body;
				// Elide always-empty children so repeating a group costs only its useful work.
				if (child.maximum) result.children.push_back(std::move(child));
			}
			return result;
		}
		node expression(unsigned depth) {
			node choices(kind::choice);
			do {
				if (pos == source.size() || at(')') || at('|')) error("expected a nonempty branch");
				auto branch = sequence(depth);
				choices.empty_body |= !branch.low || branch.empty_body;
				choices.maximum = std::max(choices.maximum, branch.maximum);
				choices.children.push_back(std::move(branch));
			} while (consume('|'));
			if (choices.children.size() == 1) return std::move(choices.children.front());
			return choices;
		}

	public:
		bool unbounded = false;
		explicit parser(std::string_view text) {
			if (text.size() > 4096) error("pattern exceeds 4096 bytes");
			for (std::size_t i = 0; i < text.size(); ++i) {
				if (text[i] == ' ') continue;
				source += text[i];
				if (text[i] == '\\' && i + 1 < text.size()) source += text[++i];
			}
		}
		node parse() {
			auto result = expression(0);
			if (pos != source.size()) error("unmatched closing parenthesis");
			return result;
		}
	};

	node root;
	bool unbounded;

	explicit pattern(parser parsed) : root(parsed.parse()), unbounded(parsed.unbounded) {}

public:
	explicit pattern(std::string_view source) : pattern(parser(source)) {}

	bool matches(std::string_view text) const {
		if (text.size() > root.maximum && root.maximum <= output_limit) return false;
		const auto ends = match(root, text, {{0,0}});
		return !ends.empty() && ends.back().second == text.size();
	}
};

} // namespace csitest
