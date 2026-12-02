#include "engine.hpp"
#include "worker.hpp"
#include <fstream>
#include <iostream>

namespace fs = std::filesystem;
using Json = nlohmann::json;

int main(int argc, char** argv) {
	try {
		if (argc >= 2 && (std::string(argv[1]) == "worker" || std::string(argv[1]) == "worker-once")) {
			// Installed service units from older releases pass an unused fourth argument.
			if (argc != 3 && argc != 4)
				throw std::runtime_error("usage: catsilicide worker|worker-once OJ_HOME");
			return run_worker(argv[2], std::string(argv[1]) == "worker-once");
		}
		if (argc != 3)
			throw std::runtime_error("usage: catsilicide REQUEST.json NEW_RESULT_DIRECTORY");
		std::ifstream manifest(argv[1]);
		auto request = Json::parse(manifest);
		auto base = fs::absolute(argv[1]).parent_path();
		auto resolve = [&](Json& object, const char* field) {
			if (object.contains(field))
				object[field] = (base / object.at(field).get<std::string>()).string();
		};
		for (const char* field : {"source", "policy", "checker", "interactor", "input"})
			resolve(request, field);
		if (request.contains("files"))
			for (auto& file : request.at("files")) resolve(file, "path");
		if (request.contains("cases"))
			for (auto& point : request.at("cases")) {
				resolve(point, "input");
				resolve(point, "answer");
				resolve(point, "output");
			}
		const auto root = fs::absolute(argv[2]);
		if (!fs::create_directory(root))
			throw std::runtime_error("result directory already exists");
		fs::permissions(root, fs::perms::owner_all);
		std::cout << judge(request, root).dump() << '\n';
		return 0;
	} catch (const std::exception& e) {
		std::cout << Json{{"verdict", "JE"}, {"message", e.what()}}.dump() << '\n';
		return 1;
	}
}
