#include "worker.hpp"
#include "engine.hpp"
#include <chrono>
#include <cstdlib>
#include <fcntl.h>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <sqlite3.h>
#include <stdexcept>
#include <sys/file.h>
#include <thread>
#include <unistd.h>

namespace {
using Json = nlohmann::json;
namespace fs = std::filesystem;

class Database {
public:
	sqlite3* handle = nullptr;
	explicit Database(const fs::path& path) {
		if (sqlite3_open_v2(path.c_str(), &handle, SQLITE_OPEN_READWRITE, nullptr) != SQLITE_OK)
			throw std::runtime_error("cannot open site database");
		sqlite3_busy_timeout(handle, 15000);
		exec("PRAGMA foreign_keys=ON");
	}
	~Database() {
		sqlite3_close(handle);
	}
	void exec(const char* sql) {
		if (sqlite3_exec(handle, sql, nullptr, nullptr, nullptr) != SQLITE_OK)
			throw std::runtime_error(sqlite3_errmsg(handle));
	}
};

class Query {
	sqlite3_stmt* stmt = nullptr;
	sqlite3* db;

public:
	Query(Database& connection, const char* sql) : db(connection.handle) {
		if (sqlite3_prepare_v2(db, sql, -1, &stmt, nullptr) != SQLITE_OK)
			throw std::runtime_error(sqlite3_errmsg(db));
	}
	~Query() {
		sqlite3_finalize(stmt);
	}
	void bind(int i, const std::string& v) {
		if (sqlite3_bind_text(stmt, i, v.data(), v.size(), SQLITE_TRANSIENT) != SQLITE_OK)
			throw std::runtime_error(sqlite3_errmsg(db));
	}
	void bind(int i, sqlite3_int64 v) {
		if (sqlite3_bind_int64(stmt, i, v) != SQLITE_OK)
			throw std::runtime_error(sqlite3_errmsg(db));
	}
	bool step() {
		int rc = sqlite3_step(stmt);
		if (rc == SQLITE_DONE)
			return false;
		if (rc != SQLITE_ROW)
			throw std::runtime_error(sqlite3_errmsg(db));
		return true;
	}
	sqlite3_int64 number(int i) const {
		return sqlite3_column_int64(stmt, i);
	}
	std::string text(int i) const {
		auto* value = sqlite3_column_text(stmt, i);
		return value ? std::string(reinterpret_cast<const char*>(value), sqlite3_column_bytes(stmt, i))
					 : "";
	}
};

class Transaction {
	Database& db;
	bool committed = false;

public:
	explicit Transaction(Database& db) : db(db) {
		db.exec("BEGIN IMMEDIATE");
	}
	~Transaction() {
		if (!committed)
			sqlite3_exec(db.handle, "ROLLBACK", nullptr, nullptr, nullptr);
	}
	void commit() {
		db.exec("COMMIT");
		committed = true;
	}
};

bool process(Database& db, const fs::path& artifacts, const fs::path& vendor, int retention) {
	sqlite3_int64 submission, judgement;
	std::string kind, data, payload;
	{
		Transaction tx(db);
		Query next(
			db, R"(SELECT j.id,h.id,j.kind,v.data,j.payload FROM jobs j JOIN queue_order q ON q.job=j.id
			LEFT JOIN versions v ON v.id=j.version
			LEFT JOIN judgements h ON h.submission_id=j.id AND h.current=1
			WHERE j.state='queued' AND j.kind IN ('verify','submit','selftest','trial')
			ORDER BY q.ticket LIMIT 1)");
		if (!next.step())
			return false;
		submission = next.number(0);
		judgement = next.number(1);
		kind = next.text(2);
		data = next.text(3);
		payload = next.text(4);
		Query claim(db, "UPDATE jobs SET state='running' WHERE id=?");
		claim.bind(1, submission);
		claim.step();
		tx.commit();
	}
	Json result, verified;
	std::string snapshot;
	const bool author_job = kind == "verify" || kind == "trial";
	const auto root = artifacts / (author_job ? kind + "-" + std::to_string(submission)
													: "judgement-" + std::to_string(judgement));
	try {
		// A crash may leave a partial attempt. Its directory is never reused.
		auto pattern = (root.string() + "-XXXXXX");
		if (!mkdtemp(pattern.data()))
			throw std::runtime_error("cannot create attempt directory");
		{
			Query track(db, "INSERT INTO judge_materials(directory,job,judgement,expires) "
							"VALUES(?,?,NULLIF(?,0),datetime('now',?))");
			track.bind(1, fs::path(pattern).filename().string());
			track.bind(2, submission);
			track.bind(3, judgement);
			track.bind(4, "+" + std::to_string(retention) + " days");
			track.step();
		}
		auto body = Json::parse(payload);
		auto draft = author_job ? body : data.empty() ? Json::object() : Json::parse(data);
		result = evaluate_site_job(kind, std::move(draft), body, pattern, vendor, verified);
		if (!verified.is_null())
			snapshot = verified.dump();
	} catch (const std::exception& e) {
		std::cerr << "judgement for job " << submission << ": " << e.what() << '\n';
		result = {{"verdict", "JE"}, {"detail", "评测基础设施或题目配置异常"}};
	}
	auto packed = result.dump(-1, ' ', false, Json::error_handler_t::replace);
	Transaction tx(db);
	Query finish(db, R"(UPDATE jobs SET result=?,verified=?,state='done' WHERE id=? AND state='running'
		AND (kind IN ('verify','trial') OR EXISTS(SELECT 1 FROM judgements WHERE id=? AND current=1 AND submission_id=jobs.id)))");
	finish.bind(1, packed);
	if (!snapshot.empty()) {
		finish.bind(2, snapshot);
		for (const auto& point : verified.at("cases"))
			for (auto field : {"inFile", "outFile"})
				if (point.contains(field)) {
					Query ref(db, "INSERT OR IGNORE INTO point_files(ref) VALUES(?)");
					ref.bind(1, point.at(field).get<std::string>());
					ref.step();
				}
	}
	finish.bind(3, submission);
	finish.bind(4, judgement);
	finish.step();
	tx.commit();
	return true;
}
bool process_selftest(Database& db, const fs::path& work, const fs::path& vendor) {
	std::string token, limits, payload;
	{
		Query next(db, "SELECT token,limits,payload FROM selftests WHERE result IS NULL "
					   "AND expires>unixepoch() ORDER BY rowid LIMIT 1");
		if (!next.step())
			return false;
		token = next.text(0);
		limits = next.text(1);
		payload = next.text(2);
	}
	Json result;
	try {
		fs::create_directory(work);
		fs::permissions(work, fs::perms::owner_all);
		Json verified;
		result = evaluate_site_job("selftest", Json::parse(limits), Json::parse(payload), work, vendor, verified);
	} catch (const std::exception& e) {
		std::cerr << "selftest: " << e.what() << '\n';
		result = {{"verdict", "JE"}, {"detail", "评测基础设施或题目配置异常"}};
	}
	fs::remove_all(work);
	Query finish(db, "UPDATE selftests SET payload='{}',result=? WHERE token=?");
	finish.bind(1, result.dump(-1, ' ', false, Json::error_handler_t::replace));
	finish.bind(2, token);
	finish.step();
	return true;
}

void recover(Database& db) {
	Transaction tx(db);
	db.exec(R"(UPDATE jobs SET state='done',result='{"verdict":"JE","detail":"评测被中断"}'
		WHERE state='running' AND kind IN ('selftest','submit');
		CREATE TEMP TABLE retry_ids AS SELECT j.id FROM jobs j JOIN judgements h
		ON h.submission_id=j.id AND h.current=1 WHERE h.state='done'
		AND h.result='{"verdict":"JE","detail":"评测被中断"}';
		UPDATE judgements SET current=0 WHERE current=1 AND submission_id IN (SELECT id FROM retry_ids);
		INSERT INTO judgements(submission_id,state) SELECT id,'queued' FROM retry_ids;
		UPDATE jobs SET state='queued',result=NULL WHERE id IN (SELECT id FROM retry_ids);
		DROP TABLE retry_ids;
		UPDATE jobs SET state='queued' WHERE kind IN ('verify','trial') AND state='running')");
	tx.commit();
}

void expire(Database& db, const fs::path& artifacts) {
	Transaction tx(db);
	Query due(db, R"(SELECT m.directory,m.job,m.judgement FROM judge_materials m
		JOIN jobs j ON j.id=m.job WHERE m.expires <= CURRENT_TIMESTAMP AND j.state='done')");
	while (due.step()) {
		auto name = due.text(0);
		if (fs::path(name).filename() != name || name == "." || name == "..")
			throw std::runtime_error("invalid artifact directory");
		fs::remove_all(artifacts / name);
		Query remove(db, "DELETE FROM judge_materials WHERE directory=?");
		remove.bind(1, name);
		remove.step();
		if (due.number(2)) {
			Query history(db,
						  "UPDATE judgements SET "
						  "result=json_remove(result,'$.output','$.outputFile','$.detail') WHERE id=?");
			history.bind(1, due.number(2));
			history.step();
		}
		Query clear(db, R"(UPDATE jobs SET payload='null',version=NULL,verified=NULL,
			result=json_remove(result,'$.output','$.outputFile','$.detail') WHERE id=?
			AND NOT EXISTS(SELECT 1 FROM judge_materials m WHERE m.job=jobs.id))");
		clear.bind(1, due.number(1));
		clear.step();
	}
	db.exec(R"(DELETE FROM versions WHERE NOT EXISTS(SELECT 1 FROM problems WHERE published=versions.id)
		AND NOT EXISTS(SELECT 1 FROM contest_problems WHERE version=versions.id)
		AND NOT EXISTS(SELECT 1 FROM jobs WHERE version=versions.id))");
	// Only this worker writes generated files. At this point no verification is in flight.
	// Failed or interrupted verification can leave files before its snapshot was committed.
	auto generated = artifacts.parent_path() / "points" / "generated";
	if (fs::is_directory(generated)) {
		for (const auto& entry : fs::directory_iterator(generated)) {
			Query track(db, "INSERT OR IGNORE INTO point_files(ref) VALUES(?)");
			track.bind(1, "generated/" + entry.path().filename().string());
			track.step();
		}
	}
	db.exec("DELETE FROM studio_stages WHERE expires < unixepoch()");
	db.exec("DELETE FROM selftests WHERE expires<=unixepoch()");
	// Attachment uploads are immutable and may belong to an uncommitted studio stage.
	db.exec(R"(WITH documents(data) AS (
		SELECT draft FROM problems UNION ALL SELECT draft FROM studio_stages UNION ALL SELECT data FROM versions
		UNION ALL SELECT payload FROM jobs WHERE kind='verify' UNION ALL SELECT verified FROM jobs WHERE verified IS NOT NULL
	) DELETE FROM attachment_blobs WHERE digest NOT IN (
		SELECT json_extract(f.value,'$.digest') FROM documents d,json_each(d.data,'$.publicFiles') f
	))");
	Query unused(db, R"(WITH drafts(data) AS (
		SELECT draft FROM problems UNION ALL SELECT draft FROM studio_stages UNION ALL SELECT data FROM versions UNION ALL
		SELECT payload FROM jobs WHERE kind IN ('verify','trial') UNION ALL SELECT verified FROM jobs WHERE verified IS NOT NULL
	), refs AS (
		SELECT json_extract(c.value,'$.inFile') AS ref,json_extract(c.value,'$.outFile') AS answer
		FROM drafts d,json_each(d.data,'$.cases') c
	), live AS (SELECT ref FROM refs WHERE ref IS NOT NULL UNION SELECT answer FROM refs WHERE answer IS NOT NULL
		UNION SELECT json_extract(a.value,'$.outFile') FROM jobs j,json_each(j.payload,'$.answers') a
		WHERE j.kind='submit')
	SELECT ref FROM point_files EXCEPT SELECT ref FROM live)");
	while (unused.step()) {
		auto ref = fs::path(unused.text(0));
		if (ref.is_absolute() || ref.parent_path().empty() || ref.parent_path().has_parent_path() ||
			ref.parent_path() == ".." || ref.filename() == ".." || ref.filename() == ".")
			throw std::runtime_error("invalid material reference");
		fs::remove(artifacts.parent_path() / "points" / ref);
		Query clear(db, "DELETE FROM point_files WHERE ref=?");
		clear.bind(1, ref.string());
		clear.step();
	}
	tx.commit();
}

} // namespace

int run_worker(const fs::path& home, const fs::path& vendor, bool once) {
	// The kernel releases this lock even after SIGKILL.
	int lock =
		open((home / "native-worker.lock").c_str(), O_CREAT | O_RDWR | O_CLOEXEC | O_NOFOLLOW, 0600);
	if (lock < 0 || flock(lock, LOCK_EX | LOCK_NB))
		throw std::runtime_error("native worker lock unavailable");
	Database db(home / "oj.sqlite");
	{
		Query schema(db, "PRAGMA user_version");
		if (!schema.step() || schema.number(0) != 1)
			throw std::runtime_error("expected site database format 1");
	}
	auto artifacts = fs::absolute(home / "artifacts");
	fs::create_directories(artifacts);
	fs::permissions(artifacts, fs::perms::owner_all);
	const char* days = std::getenv("OJ_RETENTION_DAYS");
	int retention = days ? std::stoi(days) : 30;
	if (retention < 0 || retention > 36500)
		throw std::invalid_argument("invalid OJ_RETENTION_DAYS");
	const auto scratch = artifacts / "selftest-work";
	fs::remove_all(scratch); // Discard an interrupted request before reusing the workspace.
	const auto tool_dir = fs::absolute(vendor);
	recover(db);
	auto next_purge = std::chrono::steady_clock::now();
	do {
		if (std::chrono::steady_clock::now() >= next_purge) {
			expire(db, artifacts);
			next_purge = std::chrono::steady_clock::now() + std::chrono::minutes(1);
		}
		const bool judged = process(db, artifacts, tool_dir, retention);
		const bool tested = (!once || !judged) && process_selftest(db, scratch, tool_dir);
		if (!judged && !tested && !once)
			std::this_thread::sleep_for(std::chrono::milliseconds(400));
	} while (!once);
	close(lock);
	return 0;
}
