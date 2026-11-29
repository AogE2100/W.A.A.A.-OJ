#include "engine.hpp"
#include "dialogue.hpp"
#include "files.hpp"
#include "isolate.hpp"
#include "scoring.hpp"
#include <optional>
#include <regex>
#include <set>
#include <signal.h>

#include <algorithm>
#include <cmath>
#include <cctype>
#include <fstream>
#include <iostream>
#include <nlohmann/json.hpp>
#include <stdexcept>
#include <unistd.h>

using waaa::Box;
using waaa::Execution;
using waaa::Limits;
namespace fs = std::filesystem;
using Json = nlohmann::json;

namespace {

struct Language {
	std::string source;
	std::string artifact;
	std::vector<std::string> compile;
	std::vector<std::string> run;
};

constexpr char author_profile[] = "waaa-author-1";

Language author_language(const std::string& id) {
	const auto base = "/usr/local/lib/" + std::string(author_profile) + "/";
	if (id == "cpp" || id == "c") {
		const bool cpp = id == "cpp";
		const std::string source = cpp ? "main.cpp" : "main.c";
		return {source, "program", {base + (cpp ? "gcc/g++" : "gcc/gcc"), cpp ? "-std=gnu++20" : "-std=gnu11",
				"-O2", "-pipe", source, "-o", "program", "-lm"}, {"./program"}};
	}
	if (id == "python3") {
		const auto python = base + "pypy/bin/pypy3";
		return {"main.py", "main.py", {python, "-m", "py_compile", "main.py"}, {python, "main.py"}};
	}
	if (id == "java")
		return {"Main.java", "classes", {base + "jdk/bin/javac", "-encoding", "UTF-8", "-d", "classes", "Main.java"},
				{base + "jdk/bin/java", "-XX:+UseSerialGC", "-cp", "classes", "Main"}};
	if (id == "kotlin") {
		const auto home = base + "kotlinc";
		return {"Main.kt", "classes", {base + "jdk/bin/java", "-Xmx512m", "-XX:+UseSerialGC", "-cp",
				home + "/lib/kotlin-compiler.jar", "org.jetbrains.kotlin.cli.jvm.K2JVMCompiler",
				"-kotlin-home", home, "-jdk-home", base + "jdk", "-d", "classes", "Main.kt"},
				{base + "jdk/bin/java", "-XX:+UseSerialGC", "-cp", "classes:" + home + "/lib/kotlin-stdlib.jar", "MainKt"}};
	}
	throw std::runtime_error("unsupported language: " + id);
}

Language published_tool(const Json& request, const std::string& id) {
	if (request.value("authorToolchain", std::string(author_profile)) != author_profile)
		throw std::runtime_error("unknown author toolchain profile");
	return author_language(id);
}

Language contestant_language(const std::string& id) {
	const std::string suffix = std::string("@") + author_profile;
	if (id.size() > suffix.size() && id.compare(id.size() - suffix.size(), suffix.size(), suffix) == 0) {
		auto variant = id.substr(0, id.size() - suffix.size());
		if (variant == "cpp14" || variant == "cpp17" || variant == "cpp23") {
			auto lang = author_language("cpp");
			lang.compile[1] = "-std=gnu++" + variant.substr(3);
			return lang;
		}
		if (variant == "java17") {
			const std::string bin = "/usr/local/lib/waaa-jdk-17.0.17/bin/";
			auto lang = author_language("java");
			lang.compile.front() = bin + "javac";
			lang.run.front() = bin + "java";
			if (!fs::exists(lang.compile.front()) || !fs::exists(lang.run.front()))
				throw std::runtime_error("missing Java 17 toolchain");
			return lang;
		}
		return author_language(variant);
	}
	return author_language(id);
}

Json record(const Execution& r) {
	return {{"status", r.status},		 {"cpuSeconds", r.cpu},		{"wallSeconds", r.wall},
			{"memoryKiB", r.memory_kib}, {"exitCode", r.exit_code}, {"signal", r.signal},
			{"message", r.message}};
}

void copy_artifact(const fs::path& from, const fs::path& to) {
	const auto status = fs::symlink_status(from);
	if (fs::is_regular_file(status)) {
		fs::copy_file(from, to);
	} else if (fs::is_directory(status)) {
		fs::create_directory(to);
		for (const auto& entry : fs::directory_iterator(from))
			copy_artifact(entry.path(), to / entry.path().filename());
	} else {
		throw std::runtime_error("invalid compiler artifact");
	}
}

struct Program {
	Language lang;
	fs::path artifact;
	Execution build;
};

Program build(Language lang, const fs::path& source, const fs::path& root,
			  const fs::path& testlib = {}, const Json& files = nullptr) {
	Box box(root);
	const bool python_files = !files.is_null() && lang.source == "main.py";
	if (files.is_null()) {
		fs::copy_file(source, box.work / lang.source);
	} else {
		if (!files.is_array() || files.empty() || files.size() > 10)
			throw std::invalid_argument("expected 1 to 10 sources");
		std::vector<std::string> units;
		std::set<std::string> names;
		const auto ext = fs::path(lang.source).extension().string();
		static const std::regex filename("[A-Za-z0-9_][A-Za-z0-9_.-]{0,95}");
		for (const auto& file : files) {
			const auto name = file.at("name").get<std::string>();
			const auto suffix = fs::path(name).extension();
			bool cpp = ext == ".cpp", c = ext == ".c";
			bool header = (cpp || c) && (suffix == ".h" || (cpp && (suffix == ".hpp" || suffix == ".hh" || suffix == ".hxx")));
			if (!std::regex_match(name, filename) || !names.insert(name).second ||
				(!header && suffix != ext && !(cpp && (suffix == ".cc" || suffix == ".cxx" || suffix == ".c"))))
				throw std::invalid_argument("invalid source filename");
			if (!header)
				units.push_back(name);
			fs::copy_file(file.at("path").get<std::string>(), box.work / name);
		}
		if (units.empty())
			throw std::invalid_argument("missing source file");
		auto pos = std::find(lang.compile.begin(), lang.compile.end(), lang.source);
		pos = lang.compile.erase(pos);
		lang.compile.insert(pos, units.begin(), units.end());
		if (python_files) {
			lang.compile.insert(lang.compile.begin() + 1, "-I");
			lang.artifact = "modules";
			lang.run.back() = "modules/" + units.front();
		} else if (ext == ".java" || ext == ".kt") {
			auto entry = fs::path(units.front()).stem().string();
			if (ext == ".kt") {
				for (auto& ch : entry)
					if (!std::isalnum(static_cast<unsigned char>(ch)) && ch != '_') ch = '_';
				if (entry.front() >= 'a' && entry.front() <= 'z') entry.front() -= 'a' - 'A';
				entry += "Kt";
			}
			lang.run.back() = entry;
		}
	}
	if (!testlib.empty()) {
		fs::copy_file(testlib, box.work / "upstream-testlib.h");
		std::ofstream header(box.work / "testlib.h");
		header.exceptions(std::ios::failbit | std::ios::badbit);
		header << R"(#pragma once
#include "upstream-testlib.h"
namespace {
struct WaaaTestlibLimits {
	WaaaTestlibLimits() {
		inf.maxFileSize = ouf.maxFileSize = ans.maxFileSize = size_t{8} << 30;
	}
} waaa_testlib_limits;
}
)";
	}
	if (lang.artifact == "classes")
		fs::create_directory(box.work / "classes");
	auto result = box.run(lang.compile, {30, 65, 1024, 64 * 1024, 128}, "/dev/null", root / "stdout",
						  root / "stderr");
	auto artifact = root / lang.artifact;
	if (result.status == "OK") {
		if (python_files) {
			fs::create_directory(artifact);
			for (const auto& file : files)
				fs::copy_file(file.at("path").get<std::string>(), artifact / file.at("name").get<std::string>());
		} else {
			copy_artifact(box.work / lang.artifact, artifact);
		}
	}
	return {std::move(lang), artifact, result};
}

Execution run_program(const Program& program, const fs::path& input, const fs::path& root, Limits limits,
					  const std::vector<std::string>& arguments = {}) {
	Box box(root);
	copy_artifact(program.artifact, box.work / program.lang.artifact);
	auto command = program.lang.run;
	command.insert(command.end(), arguments.begin(), arguments.end());
	return box.run(command, limits, input, root / "stdout", root / "stderr");
}

Json testlib_result(const Execution& r, const fs::path& root) {
	std::string verdict = "JE";
	if (r.status == "OK")
		verdict = "AC";
	else if (r.status == "RE" && !r.signal) {
		if (r.exit_code == 1)
			verdict = "WA";
		if (r.exit_code == 2)
			verdict = "PE";
		if (r.exit_code == 7) {
			std::ifstream report(root / "testlib-report");
			double points;
			if (report >> points && std::isfinite(points))
				return {{"verdict", "POINTS"}, {"points", points}, {"execution", record(r)}};
		}
	}
	return {{"verdict", verdict}, {"execution", record(r)}};
}

void keep_testlib_report(const Box& box, const fs::path& root) {
	auto file = box.work / "testlib-report";
	if (fs::is_regular_file(fs::symlink_status(file)) && fs::file_size(file) <= 65536)
		fs::copy_file(file, root / "testlib-report");
}

void bind_data(Box& box, const fs::path& dir, const std::map<std::string, fs::path>& files) {
	fs::create_directory(dir);
	fs::permissions(dir, fs::perms::owner_all | fs::perms::group_read | fs::perms::group_exec |
							 fs::perms::others_read | fs::perms::others_exec);
	for (const auto& [name, source] : files)
		waaa::stage_readable(source, dir / name);
	box.readonly_data = dir;
}

Json check(const Program& checker, const fs::path& input, const fs::path& output, const fs::path& answer,
		   const fs::path& root, const fs::path& feedback = {}) {
	Box box(root);
	copy_artifact(checker.artifact, box.work / "checker");
	bind_data(box, root / "data", {{"input", input}, {"output", output}, {"answer", answer}});
	if (!feedback.empty() && fs::exists(feedback))
		copy_artifact(feedback, box.work / "feedback");
	else
		fs::create_directory(box.work / "feedback");
	auto r = box.run({"./checker", "/data/input", "/data/output", "/data/answer", "testlib-report"},
					 {10, 21, 256, feedback.empty() ? 1024 : 8192, 32}, "/dev/null", root / "stdout",
					 root / "stderr");
	keep_testlib_report(box, root);
	auto result = testlib_result(r, root);
	if (fs::exists(box.work / "feedback/nextpass.in")) {
		if (feedback.empty() || result.at("verdict") != "AC")
			result["verdict"] = "JE";
		else {
			copy_artifact(box.work / "feedback/nextpass.in", root / "nextpass.in");
			fs::remove(box.work / "feedback/nextpass.in");
			result["nextPass"] = true;
		}
	}
	if (!feedback.empty()) {
		// Save only regular files and directories created in the dedicated judge feedback area.
		if (!fs::is_directory(fs::symlink_status(box.work / "feedback")))
			throw std::runtime_error("invalid feedback directory");
		if (fs::exists(feedback))
			fs::remove_all(feedback);
		copy_artifact(box.work / "feedback", feedback);
	}
	return result;
}

struct Task {
	std::optional<Program> interactor;
	int passes = 1;
	int roles = 1;
	const Program* checker = nullptr;
	bool answer_program = false;
};

Json execute_point(const Program& solution, const Task& task, const fs::path& input,
				   const fs::path& answer, const fs::path& root, Limits limits, fs::path& output,
				   const std::string& case_id, bool generate = false) {
	limits.output_kib = std::max<int>(
		limits.output_kib, std::min<uintmax_t>(uintmax_t{8} << 20, fs::file_size(answer) / 1024 + 1024));
	Json row;
	fs::path current = input;
	for (int pass = 1; pass <= task.passes; ++pass) {
		auto dir = task.passes == 1 ? root : root / ("pass-" + std::to_string(pass));
		auto command = solution.lang.run;
		std::vector<std::string> args;
		if (task.answer_program)
			args.push_back(case_id);
		if (task.passes > 1)
			args.push_back(std::to_string(pass));
		if (task.interactor) {
			Box manager(dir / "interactor");
			std::vector<std::unique_ptr<Box>> boxes;
			std::vector<Box*> participants;
			std::vector<std::vector<std::string>> commands;
			for (int i = 0; i < task.roles; ++i) {
				auto role_dir = i ? dir / ("role-" + std::to_string(i)) : dir;
				boxes.push_back(std::make_unique<Box>(role_dir / "run"));
				participants.push_back(boxes.back().get());
				copy_artifact(solution.artifact, participants.back()->work / solution.lang.artifact);
				commands.push_back(command);
				commands.back().insert(commands.back().end(), args.begin(), args.end());
				if (task.roles > 1)
					commands.back().push_back(std::to_string(i));
			}
			copy_artifact(task.interactor->artifact, manager.work / task.interactor->lang.artifact);
			bind_data(manager, dir / "manager-data", {{"input", current}, {"answer", answer}});
			auto manage = task.interactor->lang.run;
			manage.insert(manage.end(), {"/data/input", "output", "/data/answer", "testlib-report"});
			auto result = waaa::converse(participants, commands, limits, manager, manage, dir);
			keep_testlib_report(manager, dir / "interactor");
			auto decision = testlib_result(result.interactor, dir / "interactor");
			row["interactor"] = decision;
			Execution user = result.contestants.front();
			double cpu = 0;
			bool overflow = false;
			for (size_t i = 0; i < result.contestants.size(); ++i) {
				const auto& r = result.contestants[i];
				if (task.roles > 1)
					row["roles"].push_back(record(r));
				if (user.status == "OK" || r.status == "JE" ||
					(user.signal == SIGPIPE && r.status != "OK"))
					user = r;
				cpu += r.cpu;
				overflow = overflow || result.contestant_overflow[i];
			}
			row["run"] = record(user);
			row["run"]["cpuSeconds"] = cpu;
			std::string verdict = user.status;
			if (result.interactor_overflow || user.status == "JE")
				verdict = "JE";
			else if (overflow)
				verdict = "OLE";
			else if (cpu > limits.cpu)
				verdict = "TLE";
			else if (user.status == "TLE")
				verdict = "JE";
			else if (decision["verdict"] == "JE")
				verdict = "JE";
			else if (user.status == "OK" || user.signal == SIGPIPE)
				verdict = decision.at("verdict");
			row["verdict"] = verdict == "AC" ? "OK" : verdict;
			if (verdict == "POINTS")
				row["checker"] = decision;
			output = dir / "interaction.output";
			if (row["verdict"] == "OK") {
				if (!fs::is_regular_file(fs::symlink_status(manager.work / "output")))
					row["verdict"] = "JE";
				else
					fs::copy_file(manager.work / "output", output);
			}
		} else {
			auto run = run_program(solution, current, dir / "run", limits, args);
			row["run"] = record(run);
			row["verdict"] = run.status;
			output = dir / "run/stdout";
		}
		bool next = false;
		if (row.at("verdict") == "OK" && (!generate || task.passes > 1)) {
			auto checked = check(*task.checker, input, output, answer, dir / "check",
								 task.passes > 1 ? root / "feedback" : fs::path{});
			row["checker"] = checked;
			row["verdict"] = checked.at("verdict");
			next = checked.value("nextPass", false);
			if (next && pass == task.passes) {
				row["verdict"] = "JE";
				row["message"] = "checker exceeded pass limit";
			}
		}
		if (task.passes > 1) {
			Json detail = {{"number", pass}, {"run", row.at("run")}, {"verdict", row.at("verdict")}};
			for (auto k : {"roles", "interactor", "checker"})
				if (row.contains(k))
					detail[k] = row[k];
			row["passes"].push_back(std::move(detail));
		}
		if (!next || row.at("verdict") != "AC")
			break;
		current = dir / "check/nextpass.in";
		row.erase("roles");
		row.erase("checker");
	}
	return row;
}

} // namespace

Json judge(const Json& request, const fs::path& root) {
	const auto mode = request.at("mode").get<std::string>();
	if (mode != "selftest" && mode != "batch" && mode != "answers")
		throw std::runtime_error("unknown mode");
	double cpu = request.at("time");
	Limits limits{cpu, request.value("wall", 2 * cpu + 1), request.at("memory"),
				  request.value("outputKiB", 8192), 64};
	std::optional<Program> contestant;
	Json result = Json::object();
	if (mode != "answers") {
		contestant = build(contestant_language(request.at("language")), request.value("source", ""), root / "compile",
						   {}, request.value("files", Json(nullptr)));
		result["compile"] = record(contestant->build);
		if (contestant->build.status != "OK") {
			result["verdict"] = contestant->build.status == "JE" ? "JE" : "CE";
			return result;
		}
		if (mode == "selftest") {
			auto run = run_program(*contestant, request.at("input").get<std::string>(), root / "run", limits);
			result["run"] = record(run);
			result["verdict"] = run.status;
			result["outputFile"] = "run/stdout";
			return result;
		}
	}
	auto checker = build(published_tool(request, "cpp"), request.at("checker").get<std::string>(),
						 root / "checker-build", request.at("testlib").get<std::string>());
	result["checkerBuild"] = record(checker.build);
	if (checker.build.status != "OK") {
		result["verdict"] = "JE";
		return result;
	}
	Task task;
	task.answer_program = request.value("answerProgram", false);
	task.roles = request.value("roles", 1);
	if (task.roles < 1 || task.roles > 16 || (task.roles > 1 && !request.contains("interactor")))
		throw std::invalid_argument("invalid role count");
	task.passes = request.value("passes", 1);
	if (task.passes < 1 || task.passes > 64)
		throw std::invalid_argument("invalid pass count");
	task.checker = &checker;
	if (request.contains("interactor")) {
		task.interactor = build(published_tool(request, request.value("interactorLanguage", "cpp")),
								request.at("interactor").get<std::string>(),
								root / "interactor-build", request.at("testlib").get<std::string>());
		result["interactorBuild"] = record(task.interactor->build);
		if (task.interactor->build.status != "OK") {
			result["verdict"] = "JE";
			return result;
		}
	}
	const auto& cases = request.at("cases");
	if (!cases.is_object() || cases.empty())
		throw std::runtime_error("expected nonempty cases");
	waaa::Policy policy;
	if (request.contains("policy"))
		policy = waaa::Policy::load(request.at("policy").get<std::string>(), cases);
	result["showPerformance"] = policy.show_performance;
	result["cases"] = Json::array();
	std::string verdict = "AC";
	unsigned index = 0;
	bool stop = false;
	auto order = request.value("caseOrder", std::vector<std::string>{});
	if (!request.contains("caseOrder"))
		for (const auto& item : cases.items())
			order.push_back(item.key());
	if (order.size() != cases.size() || std::set<std::string>(order.begin(), order.end()).size() != order.size())
		throw std::invalid_argument("invalid case order");
	for (const auto& id : order) {
		const auto& point = cases.at(id);
		Json row = {{"id", id}};
		if (stop) {
			row["verdict"] = "SKIPPED";
		} else {
			try {
				auto point_root = root / ("case-" + std::to_string(index));
				auto input = fs::path(point.at("input").get<std::string>());
				fs::path output;
				const auto answer = point.at("answer").get<std::string>();
				if (mode == "answers") {
					if (point.contains("output")) {
						output = point.at("output").get<std::string>();
					} else {
						fs::create_directories(point_root);
						output = point_root / "missing.out";
						std::ofstream empty(output, std::ios::binary);
						empty.exceptions(std::ios::failbit | std::ios::badbit);
						row["missingOutput"] = true;
					}
					row["checker"] = check(checker, input, output, answer, point_root / "check");
					row["verdict"] = row["checker"].at("verdict");
				} else {
					row.update(execute_point(*contestant, task, input, answer, point_root, limits, output, id));
				}

				if (row["verdict"] == "POINTS" &&
					(policy.groups.empty() || row.at("checker").at("points") < 0 ||
					 row.at("checker").at("points") > policy.raw_maximum)) {
					row["verdict"] = "JE";
					row["message"] = "numeric checker outcome outside scoring policy";
				}
			} catch (const std::exception& e) {
				row["verdict"] = "JE";
				row["message"] = e.what();
			}
			const auto actual = row.at("verdict").get<std::string>();
			if (actual == "JE" || verdict == "AC")
				verdict = actual;
			stop = actual == "JE" || (actual != "AC" && policy.stop_on_failure);
		}
		result["cases"].push_back(std::move(row));
		++index;
	}
	if (verdict != "JE" && !policy.groups.empty()) {
		result["scoring"] = policy.score(result.at("cases"));
		if (result["scoring"]["score"] == result["scoring"]["maximum"])
			verdict = "AC";
	}
	if (policy.show_failed_case && (verdict == "WA" || verdict == "PE" || verdict == "TLE" ||
								   verdict == "MLE" || verdict == "OLE" || verdict == "RE")) {
		for (const auto& row : result.at("cases")) {
			if (row.at("verdict") == verdict) {
				result["failedCase"] = row.at("id");
				break;
			}
		}
	}
	result["verdict"] = verdict;
	return result;
}

namespace {
void write_file(const fs::path& file, const std::string& content) {
	std::ofstream out(file, std::ios::binary);
	out.exceptions(std::ios::failbit | std::ios::badbit);
	out.write(content.data(), static_cast<std::streamsize>(content.size()));
}

std::string read_file(const fs::path& path, size_t limit) {
	std::ifstream in(path, std::ios::binary);
	if (!in)
		throw std::runtime_error("missing artifact: " + path.string());
	std::string result(std::min<uintmax_t>(fs::file_size(path), limit), '\0');
	in.read(result.data(), static_cast<std::streamsize>(result.size()));
	result.resize(in.gcount());
	return result;
}

constexpr uintmax_t file_limit = uintmax_t{8} << 30;
constexpr uintmax_t dataset_limit = uintmax_t{20} << 30;

void link_or_copy(const fs::path& file, const fs::path& to) {
	std::error_code ec;
	fs::create_hard_link(file, to, ec);
	if (ec)
		fs::copy_file(file, to);
}

void materialize(const Json& point, const std::string& field, const fs::path& path,
				 const fs::path& store) {
	auto ref = point.find(field + "File");
	if (ref == point.end()) {
		write_file(path, point.at(field));
		return;
	}
	const auto relative = ref->get<std::string>();
	static const std::regex safe("(?:[0-9]+/[a-f0-9]{32}|generated/[a-zA-Z0-9]{6})");
	if (!std::regex_match(relative, safe))
		throw std::invalid_argument("invalid data file reference");
	link_or_copy(store / relative, path);
}

void freeze_file(Json& point, const std::string& field, const fs::path& path, const fs::path& store) {
	auto size = fs::file_size(path);
	if (size > file_limit)
		throw std::invalid_argument("file exceeds 8 GiB");
	if (size <= 262144) {
		auto bytes = read_file(path, size);
		try {
			static_cast<void>(Json(bytes).dump());
			point[field] = std::move(bytes);
			return;
		} catch (const Json::type_error&) { /* Binary files require an external reference. */
		}
	}
	fs::create_directories(store / "generated");
	auto pattern = (store / "generated/XXXXXX").string();
	int fd = mkstemp(pattern.data());
	if (fd < 0)
		throw std::runtime_error("cannot create frozen data");
	close(fd);
	fs::copy_file(path, pattern, fs::copy_options::overwrite_existing);
	point[field + "File"] = "generated/" + fs::path(pattern).filename().string();
	point[field + "Bytes"] = size;
	point.erase(field);
}

fs::path checker_source(const Json& draft, const fs::path& root, const fs::path& vendor) {
	auto cfg = draft.value("checker", Json{{"kind", "lcmp"}});
	auto kind = cfg.at("kind").get<std::string>();
	static const std::set<std::string> allowed = {"lcmp", "yesno", "nyesno", "wcmp",  "fcmp",  "icmp",
												  "ncmp", "uncmp", "dcmp",	 "rcmp4", "rcmp6", "rcmp9"};
	if (allowed.count(kind))
		return vendor / "checkers" / (kind + ".cpp");
	if (kind != "custom")
		throw std::invalid_argument("unknown checker");
	write_file(root / "checker.cpp", cfg.at("code"));
	return root / "checker.cpp";
}

Json verify_draft(Json& draft, const fs::path& root, const fs::path& vendor, bool trial) {
	const auto store = root.parent_path().parent_path() / "points";
	Json rows = Json::array();
	auto row = [&](const std::string& program, const std::string& point, const std::string& expected,
				   const std::string& actual, const std::string& detail = "") {
		rows.push_back({{"program", program},
						{"point", point},
						{"expected", expected},
						{"actual", actual},
						{"detail", detail}});
	};
	auto report = [&](bool passed) -> Json { return {{"passed", passed}, {"rows", rows}}; };
	const auto& programs = draft.at("programs");
	const auto trial_point = trial ? draft.at("trialPoint").get<std::string>() : "";
	const auto language = draft.at("default").get<std::string>();
	const auto& localized = draft.at(language);
	const bool answers = draft.value("submissionType", "source") == "answers";
	bool has_wrong = std::any_of(programs.begin(), programs.end(), [](const Json& p) {
		return std::set<std::string>{"WA", "RE", "TLE", "PE", "POINTS"}.count(
				   p.at("role").get<std::string>()) != 0;
	});
	if (!trial) {
		const std::string section = language == "en" ? "题面 → English（默认语言）" : "题面 → 中文（默认语言）";
		if (localized.value("title", "").empty())
			row("题面", "—", "标题", "未填写", "在「" + section + "」填写标题。");
		if (localized.value("body", "").empty())
			row("题面", "—", "题目描述", "未填写", "在「" + section + "」填写题目描述。");
	}
	if (draft.at("cases").empty())
		row("测试数据", "—", "至少一个评测测试点", "缺少评测测试点",
			"在「测试数据 → 评测测试点」添加数据。公共样例不计入评测测试点。");
	if (!programs.contains("validator"))
		row("出题程序", "—", "输入校验器", "缺少输入校验器", "在「出题程序」添加程序，用途选「输入校验器」。");
	if (!answers && !programs.contains("main"))
		row("出题程序", "—", "主标程", "缺少主标程", "在「出题程序」添加程序，用途选「主标程」。");
	if (!answers && !trial && !has_wrong)
		row("出题程序", "—", "至少一份预期失败或部分分的参考解", "缺少对应参考解",
			"在「出题程序」添加参考解，例如用途选「预期错误解」（WA）。也可使用预期 RE、TLE、PE 或 POINTS 的解。");
	if (!rows.empty())
		return report(false);
	auto checker = build(author_language("cpp"), checker_source(draft, root, vendor), root / "checker-build",
						 vendor / "testlib.h");
	if (checker.build.status != "OK") {
		row("checker", "编译", "OK", checker.build.status,
			read_file(root / "checker-build/stderr", 2048));
		return report(false);
	}
	std::map<std::string, Program> bins;
	int program_number = 0;
	for (const auto& [id, p] : programs.items()) {
		if (trial && p.at("role") == "generator" &&
			id != draft.at("cases").at(trial_point).value("generator", ""))
			continue;
		auto dir = root / ("program-" + std::to_string(++program_number));
		fs::create_directory(dir);
		write_file(dir / "source", p.at("code"));
		Json files = nullptr;
		if (p.contains("extraFiles")) {
			files = Json::array({{{"name", p.at("filename")}, {"path", (dir / "source").string()}}});
			for (const auto& f : p.at("extraFiles")) {
				auto file = dir / ("source-" + std::to_string(files.size()));
				write_file(file, f.at("source"));
				files.push_back({{"name", f.at("name")}, {"path", file.string()}});
			}
		}
		auto program = build(author_language(p.at("language").get<std::string>()), dir / "source", dir / "build",
							 files.is_null() ? vendor / "testlib.h" : fs::path{}, files);
		if (program.build.status != "OK") {
			row(id, "编译", "OK", program.build.status, read_file(dir / "build/stderr", 2048));
			return report(false);
		}
		bins.emplace(id, std::move(program));
	}
	Task task;
	task.roles = draft.value("roles", 1);
	if (task.roles < 1 || task.roles > 16 || (task.roles > 1 && !bins.count("interactor"))) {
		row("通信", "配置", "交互器", "角色配置无效");
		return report(false);
	}
	task.passes = draft.value("passes", 1);
	if (task.passes < 1 || task.passes > 64)
		throw std::invalid_argument("invalid pass count");
	task.checker = &checker;
	if (answers && (task.roles != 1 || task.passes != 1 || bins.count("interactor"))) {
		row("提交答案", "配置", "逐点检查答案", "请移除交互器并使用单角色单轮评测");
		return report(false);
	}
	if (bins.count("interactor"))
		task.interactor = bins.at("interactor");
	waaa::Policy policy;
	if (draft.contains("policy")) {
		write_file(root / "policy.yaml", draft.at("policy"));
		try {
			policy = waaa::Policy::load(root / "policy.yaml", draft.at("cases"));
		} catch (const std::exception& e) {
			row("YAML", "配置", "有效", e.what());
			return report(false);
		}
	}
	Limits limits{draft.at("time"), 2 * draft.at("time").get<double>() + 1, draft.at("memory"), 8192,
				  64};
	size_t test_number = 0;
	const auto tests = trial ? Json::object() : draft.value("toolTests", Json::object());
	for (const auto& [id, t] : tests.items()) {
		auto dir = root / ("tool-test-" + std::to_string(++test_number));
		fs::create_directory(dir);
		write_file(dir / "input", t.at("input"));
		auto tool = t.at("tool").get<std::string>(), expected = t.at("expected").get<std::string>();
		std::string actual;
		if (tool == "validator") {
			auto r = run_program(bins.at("validator"), dir / "input", dir / "run", limits);
			actual = r.status == "OK" ? "VALID" : (r.status == "RE" && !r.signal) ? "INVALID" : r.status;
		} else {
			write_file(dir / "answer", t.at("answer"));
			write_file(dir / "output", t.at("output"));
			auto r = check(checker, dir / "input", dir / "output", dir / "answer", dir / "check");
			actual = r.at("verdict");
			if (actual == "JE" && r["execution"]["exitCode"] == 3 && r["execution"]["status"] == "RE")
				actual = "FAIL";
			if (actual == "POINTS" && expected == "POINTS" &&
				std::abs(r["points"].get<double>() - t.at("points").get<double>()) > 1e-8)
				actual = "POINTS " + std::to_string(r["points"].get<double>());
		}
		row(tool, id, expected, actual);
		if (expected != actual)
			return report(false);
	}
	std::vector<std::pair<std::string, fs::path>> points;
	size_t point_number = 0;
	uintmax_t bytes = 0;
	std::vector<std::string> ids;
	for (const auto& item : draft.at("cases").items())
		ids.push_back(item.key());
	std::sort(ids.begin(), ids.end(), [](const auto& a, const auto& b) {
		return a.size() == b.size() ? a < b : a.size() < b.size();
	});
	draft["caseOrder"] = ids;
	for (const auto& key : ids) {
		if (trial && key != trial_point)
			continue;
		auto& point = draft.at("cases").at(key);
		auto dir = root / ("case-" + std::to_string(++point_number));
		fs::create_directory(dir);
		points.emplace_back(key, dir);
		if (point.at("source") == "generated") {
			auto gen = point.at("generator").get<std::string>();
			if (!programs.contains(gen) || programs.at(gen).at("role") != "generator") {
				row(gen, key, "生成输入", "生成器缺失");
				return report(false);
			}
			auto args = point.at("args").get<std::vector<std::string>>();
			args.push_back(point.at("seed"));
			auto gen_limits = limits;
			gen_limits.output_kib = file_limit / 1024;
			auto r = run_program(bins.at(gen), "/dev/null", dir / "generate", gen_limits, args);
			if (r.status != "OK") {
				row(gen, key, "OK", r.status);
				return report(false);
			}
			freeze_file(point, "in", dir / "generate/stdout", store);
		}
		materialize(point, "in", dir / "input", store);
		auto valid = run_program(bins.at("validator"), dir / "input", dir / "validate", limits);
		if (valid.status != "OK") {
			row("validator", key, "OK", valid.status == "RE" ? "输入非法" : valid.status,
				read_file(dir / "validate/stderr", 2048));
			return report(false);
		}
		bool has_answer = point.contains("out") || point.contains("outFile");
		if (has_answer)
			materialize(point, "out", dir / "answer", store);
		else
			write_file(dir / "answer", "");
		if (answers && has_answer && !bins.count("main")) {
			auto checked = check(checker, dir / "input", dir / "answer", dir / "answer", dir / "official-check");
			auto verdict = checked.at("verdict").get<std::string>();
			bool full = verdict == "AC" || (verdict == "POINTS" && !policy.groups.empty() && checked.at("points") == policy.raw_maximum);
			row("checker", key, "标准答案获满分", verdict);
			if (!full) return report(false);
		} else if (answers && !bins.count("main")) {
			row("标准答案", key, "已提供", "请上传标准答案或提供主标程生成答案");
			return report(false);
		} else {
			auto reference_limits = limits;
			reference_limits.output_kib = file_limit / 1024;
			fs::path output;
			auto reference = execute_point(bins.at("main"), task, dir / "input", dir / "answer",
										   dir / "reference", reference_limits, output, key, true);
			if (reference["verdict"] != "OK" && reference["verdict"] != "AC" &&
				!(reference["verdict"] == "POINTS" && reference["checker"]["points"] == policy.raw_maximum &&
				  !policy.groups.empty())) {
				row("main", key, "AC", reference.at("verdict"));
				return report(false);
			}
			if (!has_answer) {
				freeze_file(point, "out", output, store);
				fs::copy_file(output, dir / "answer", fs::copy_options::overwrite_existing);
			}
		}
		bytes += fs::file_size(dir / "input") + fs::file_size(dir / "answer");
		if (bytes > dataset_limit) {
			row("数据", key, "20 GiB 以内", "超过限额");
			return report(false);
		}
	}
	bool passed = true;
	program_number = 0;
	for (const auto& [id, p] : programs.items()) {
		const std::string role = p.at("role");
		if (role == "generator" || role == "validator" || role == "interactor")
			continue;
		const std::string expected = role == "main" ? "AC" : role;
		std::string overall = "AC";
		++program_number;
		for (const auto& [key, dir] : points) {
			auto run_root = dir / ("reference-" + std::to_string(program_number));
			fs::path output;
			auto r = execute_point(bins.at(id), task, dir / "input", dir / "answer", run_root, limits,
								   output, key);
			auto actual = r.at("verdict").get<std::string>();
			std::string detail;
			if (r.contains("checker")) {
				auto checked = r.at("checker");
				if (actual == "POINTS" && !policy.groups.empty()) {
					double raw = checked.at("points");
					if (raw < 0 || raw > policy.raw_maximum)
						actual = "JE";
					else if (raw == policy.raw_maximum && expected == "AC")
						actual = "AC";
				}
				auto dir = task.passes > 1 ? run_root / ("pass-" + std::to_string(r["passes"].size()))
										   : run_root;
				auto stderr_file = dir / "check/testlib-report";
				if (!fs::exists(stderr_file))
					stderr_file = dir / "check/stderr";
				if (fs::exists(stderr_file))
					detail = read_file(stderr_file, 2048);
			}
			if (actual == "POINTS" && policy.groups.empty())
				actual = "JE";
			row(id, key, expected, actual, detail);
			if (actual == "JE" || overall == "AC" || (actual != "AC" && overall == expected))
				overall = actual;
		}
		if (trial) {
			if (overall == "JE")
				passed = false;
			continue;
		}
		row(id, "整题", expected, overall, expected == "WA" && overall == "AC" ? "覆盖不足" : "");
		if (overall != expected)
			passed = false;
	}
	return report(passed);
}
} // namespace

Json evaluate_site_job(const std::string& kind, Json draft, const Json& payload, const fs::path& root,
					   const fs::path& vendor, Json& verified) {
	if (kind == "verify" || kind == "trial") {
		auto report = verify_draft(draft, root, vendor, kind == "trial");
		if (kind == "verify" && report.at("passed").get<bool>()) {
			draft["authorToolchain"] = author_profile;
			verified = std::move(draft);
		}
		return report;
	}
	const bool answers = draft.value("submissionType", "source") == "answers";
	Json request = {{"mode", answers ? "answers" : kind == "selftest" ? "selftest" : "batch"},
					{"time", draft.value("time", 2)}, {"memory", draft.value("memory", 256)}};
	if (!answers) {
		request["language"] = payload.at("language");
		if (payload.contains("files")) {
			request["files"] = Json::array();
			for (const auto& f : payload.at("files")) {
				auto path = root / ("source-" + std::to_string(request["files"].size()));
				write_file(path, f.at("source"));
				request["files"].push_back({{"name", f.at("name")}, {"path", path.string()}});
			}
		} else {
			write_file(root / "source", payload.at("source"));
			request["source"] = (root / "source").string();
		}
	}
	if (kind == "selftest") {
		write_file(root / "input", payload.at("input"));
		request["input"] = (root / "input").string();
	} else {
		request["authorToolchain"] = draft.at("authorToolchain");
		request["checker"] = checker_source(draft, root, vendor).string();
		request["testlib"] = (vendor / "testlib.h").string();
		request["roles"] = draft.value("roles", 1);
		request["passes"] = draft.value("passes", 1);
		if (draft.at("programs").contains("interactor")) {
			const auto& interactor = draft.at("programs").at("interactor");
			write_file(root / "interactor-source", interactor.at("code"));
			request["interactor"] = (root / "interactor-source").string();
			request["interactorLanguage"] = interactor.at("language");
		}
		request["cases"] = Json::object();
		if (draft.contains("caseOrder")) request["caseOrder"] = draft.at("caseOrder");
		size_t ordinal = 0;
		for (const auto& [id, point] : draft.at("cases").items()) {
			auto prefix = root / std::to_string(++ordinal);
			auto input = prefix.string() + ".in", answer = prefix.string() + ".ans";
			auto store = root.parent_path().parent_path() / "points";
			materialize(point, "in", input, store);
			materialize(point, "out", answer, store);
			request["cases"][id] = {{"input", input}, {"answer", answer}};
			if (answers && payload.at("answers").contains(id)) {
				auto output = prefix.string() + ".submitted";
				materialize(payload.at("answers").at(id), "out", output, store);
				request["cases"][id]["output"] = output;
			}
		}
		if (draft.contains("policy")) {
			write_file(root / "policy.yaml", draft.at("policy"));
			request["policy"] = (root / "policy.yaml").string();
		}
	}
	Json replay = request;
	for (const char* key : {"source", "policy", "checker", "testlib", "interactor", "input"})
		if (request.contains(key)) {
			fs::path source = request.at(key).get<std::string>();
			auto name = std::string("frozen-") + key;
			fs::copy_file(source, root / name);
			replay[key] = name;
		}
	if (replay.contains("files"))
		for (auto& f : replay.at("files"))
			f["path"] = fs::path(f.at("path").get<std::string>()).filename().string();
	if (replay.contains("cases"))
		for (auto& point : replay.at("cases")) {
			for (auto key : {"input", "answer", "output"})
				if (point.contains(key)) point[key] = fs::path(point.at(key).get<std::string>()).filename().string();
		}
	write_file(root / "request.json", replay.dump(2));
	auto result = judge(request, root);
	if (result.at("verdict") == "CE")
		result["detail"] = read_file(root / "compile/stderr", 2048);
	if (kind == "selftest" && result.contains("outputFile")) {
		auto file = root / result.at("outputFile").get<std::string>();
		result["output"] = read_file(file, 65536);
		result["truncated"] = fs::file_size(file) > 65536;
	}
	return result;
}
