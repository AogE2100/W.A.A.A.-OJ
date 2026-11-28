CREATE TABLE IF NOT EXISTS settings(secret TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(
	id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
	admin INTEGER DEFAULT 0, author INTEGER DEFAULT 0,
	external INTEGER NOT NULL DEFAULT 0 CHECK(external IN (0,1)));
CREATE TABLE IF NOT EXISTS user_profiles(
	user INTEGER PRIMARY KEY REFERENCES users, motto TEXT NOT NULL, email TEXT NOT NULL, blog TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS contests(
	id INTEGER PRIMARY KEY, name TEXT NOT NULL, starts_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS contest_results(
	user INTEGER NOT NULL REFERENCES users, contest INTEGER NOT NULL REFERENCES contests,
	place INTEGER CHECK(place > 0), rating_after INTEGER, PRIMARY KEY(user,contest));
CREATE TABLE IF NOT EXISTS admin_invites(
	owner INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
	code TEXT NOT NULL UNIQUE DEFAULT ('waaa-' || lower(hex(randomblob(16)))));
CREATE TABLE IF NOT EXISTS admin_external_invites(
	owner INTEGER PRIMARY KEY REFERENCES admin_invites(owner) ON DELETE CASCADE,
	code TEXT NOT NULL UNIQUE DEFAULT ('waaa-ext-' || lower(hex(randomblob(16)))));
CREATE TRIGGER IF NOT EXISTS external_invite_on_internal AFTER INSERT ON admin_invites
BEGIN
	INSERT INTO admin_external_invites(owner) VALUES(NEW.owner);
END;
INSERT OR IGNORE INTO admin_external_invites(owner) SELECT owner FROM admin_invites;
CREATE TRIGGER IF NOT EXISTS admin_invite_on_insert AFTER INSERT ON users
WHEN NEW.admin=1
BEGIN
	INSERT INTO admin_invites(owner) VALUES(NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS admin_invite_on_promotion AFTER UPDATE OF admin ON users
WHEN NEW.admin=1 AND OLD.admin IS NOT 1
BEGIN
	INSERT INTO admin_invites(owner) VALUES(NEW.id) ON CONFLICT(owner) DO NOTHING;
END;
INSERT INTO admin_invites(owner)
	SELECT id FROM users WHERE admin=1 AND NOT EXISTS(SELECT 1 FROM admin_invites WHERE owner=users.id);
DROP TABLE IF EXISTS invites;
CREATE TABLE IF NOT EXISTS problems(
	id INTEGER PRIMARY KEY, owner INTEGER REFERENCES users, rev INTEGER NOT NULL,
	draft TEXT NOT NULL, published INTEGER REFERENCES versions, modified_at INTEGER,
	external_open INTEGER NOT NULL DEFAULT 0 CHECK(external_open IN (0,1)));
CREATE TABLE IF NOT EXISTS versions(
	id INTEGER PRIMARY KEY, problem INTEGER REFERENCES problems, rev INTEGER,
	data TEXT NOT NULL, UNIQUE(problem,rev));
CREATE TABLE IF NOT EXISTS jobs(
	id INTEGER PRIMARY KEY, kind TEXT NOT NULL, problem INTEGER REFERENCES problems,
	user INTEGER REFERENCES users, rev INTEGER NOT NULL, version INTEGER REFERENCES versions,
	payload TEXT NOT NULL, state TEXT DEFAULT 'queued', result TEXT, verified TEXT,
	created TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX IF NOT EXISTS jobs_queue ON jobs(state,id);
CREATE INDEX IF NOT EXISTS jobs_personal_submissions ON jobs(user,problem,id) WHERE kind='submit';

CREATE TABLE IF NOT EXISTS judgements(
	id INTEGER PRIMARY KEY,
	submission_id INTEGER NOT NULL REFERENCES jobs(id),
	current INTEGER NOT NULL DEFAULT 1 CHECK(current IN (0,1)),
	state TEXT NOT NULL CHECK(state IN ('queued','running','done')),
	result TEXT,
	created TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
	finished TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS judgements_current ON judgements(submission_id) WHERE current=1;
CREATE INDEX IF NOT EXISTS judgements_submission ON judgements(submission_id,id);
CREATE TRIGGER IF NOT EXISTS jobs_create_judgement AFTER INSERT ON jobs
WHEN NEW.kind IN ('submit','selftest')
BEGIN
	INSERT INTO judgements(submission_id,state,result) VALUES(NEW.id,NEW.state,NEW.result);
END;
INSERT INTO judgements(submission_id,state,result)
	SELECT j.id,j.state,j.result FROM jobs j WHERE j.kind IN ('submit','selftest')
	AND NOT EXISTS(SELECT 1 FROM judgements h WHERE h.submission_id=j.id);
CREATE TRIGGER IF NOT EXISTS jobs_update_judgement AFTER UPDATE OF state,result ON jobs
WHEN NEW.kind IN ('submit','selftest')
BEGIN
	UPDATE judgements SET state=NEW.state,result=NEW.result,
		finished=CASE WHEN NEW.state='done' THEN coalesce(finished,CURRENT_TIMESTAMP) ELSE NULL END
	WHERE submission_id=NEW.id AND current=1;
END;

CREATE TABLE IF NOT EXISTS judge_materials(
	directory TEXT PRIMARY KEY,
	job INTEGER NOT NULL REFERENCES jobs,
	judgement INTEGER REFERENCES judgements,
	expires TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS judge_materials_expiry ON judge_materials(expires);

CREATE TABLE IF NOT EXISTS point_files(ref TEXT PRIMARY KEY);

CREATE TABLE IF NOT EXISTS queue_order(
	ticket INTEGER PRIMARY KEY AUTOINCREMENT,
	job INTEGER UNIQUE NOT NULL REFERENCES jobs
);
CREATE TRIGGER IF NOT EXISTS queue_on_insert AFTER INSERT ON jobs WHEN NEW.state='queued'
BEGIN
	INSERT INTO queue_order(job) VALUES(NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS queue_on_state AFTER UPDATE OF state ON jobs WHEN OLD.state<>NEW.state
BEGIN
	DELETE FROM queue_order WHERE job=NEW.id;
	INSERT INTO queue_order(job) SELECT NEW.id WHERE NEW.state='queued';
END;
INSERT INTO queue_order(job) SELECT id FROM jobs j WHERE state='queued'
	AND NOT EXISTS(SELECT 1 FROM queue_order q WHERE q.job=j.id) ORDER BY id;

CREATE TABLE IF NOT EXISTS teams(
	id INTEGER PRIMARY KEY, name TEXT NOT NULL, captain INTEGER NOT NULL REFERENCES users, disbanded INTEGER NOT NULL DEFAULT 0 CHECK(disbanded IN (0,1)));
CREATE TABLE IF NOT EXISTS team_members(
	team INTEGER NOT NULL REFERENCES teams, user INTEGER NOT NULL REFERENCES users,
	joined INTEGER NOT NULL CHECK(joined IN (0,1)), PRIMARY KEY(team,user));
CREATE INDEX IF NOT EXISTS team_members_user ON team_members(user,joined);
CREATE TABLE IF NOT EXISTS problem_lists(
	id INTEGER PRIMARY KEY, title TEXT NOT NULL, owner INTEGER NOT NULL REFERENCES users,
	team INTEGER REFERENCES teams, revision INTEGER NOT NULL DEFAULT 1);
CREATE TABLE IF NOT EXISTS list_problems(
	list INTEGER NOT NULL REFERENCES problem_lists, problem INTEGER NOT NULL REFERENCES problems,
	position INTEGER NOT NULL, PRIMARY KEY(list,problem), UNIQUE(list,position));

-- Historic imported results have no event configuration or entry roster.
CREATE TABLE IF NOT EXISTS contest_settings(
	contest INTEGER PRIMARY KEY REFERENCES contests, ends_at INTEGER NOT NULL, freeze_minutes INTEGER NOT NULL,
	external_open INTEGER NOT NULL DEFAULT 0 CHECK(external_open IN (0,1)),
	released INTEGER NOT NULL DEFAULT 0 CHECK(released IN (0,1)));
CREATE TABLE IF NOT EXISTS contest_problems(
	contest INTEGER NOT NULL REFERENCES contests, problem INTEGER NOT NULL REFERENCES problems,
	version INTEGER NOT NULL REFERENCES versions, position INTEGER NOT NULL,
	PRIMARY KEY(contest,problem), UNIQUE(contest,position));
CREATE INDEX IF NOT EXISTS contest_problem_versions ON contest_problems(version);
CREATE TABLE IF NOT EXISTS contest_entries(
	id INTEGER PRIMARY KEY, contest INTEGER NOT NULL REFERENCES contests, team INTEGER REFERENCES teams,
	name TEXT NOT NULL, UNIQUE(contest,team), UNIQUE(contest,id));
CREATE TABLE IF NOT EXISTS contest_roster(
	contest INTEGER NOT NULL, entry INTEGER NOT NULL, user INTEGER NOT NULL REFERENCES users,
	PRIMARY KEY(contest,user), FOREIGN KEY(contest,entry) REFERENCES contest_entries(contest,id));
CREATE INDEX IF NOT EXISTS contest_roster_entry ON contest_roster(entry);
CREATE TABLE IF NOT EXISTS contest_jobs(
	job INTEGER PRIMARY KEY REFERENCES jobs, entry INTEGER NOT NULL REFERENCES contest_entries);
CREATE INDEX IF NOT EXISTS contest_jobs_entry ON contest_jobs(entry);

-- A row is created only when a contest is published as rated.
CREATE TABLE IF NOT EXISTS rated_contests(
	contest INTEGER PRIMARY KEY REFERENCES contests, dirty INTEGER NOT NULL DEFAULT 1);
CREATE INDEX IF NOT EXISTS rated_dirty ON rated_contests(dirty,contest);
CREATE TABLE IF NOT EXISTS rating_changes(
	contest INTEGER NOT NULL REFERENCES rated_contests, user INTEGER NOT NULL REFERENCES users,
	rating_after REAL NOT NULL, delta REAL NOT NULL, unit_delta REAL NOT NULL, PRIMARY KEY(contest,user));
CREATE INDEX IF NOT EXISTS ratings_by_user ON rating_changes(user,contest);
CREATE VIEW IF NOT EXISTS rating_history AS
	SELECT r.user,r.contest,r.rating_after,s.ends_at AS effective_at FROM rating_changes r
	JOIN contest_settings s ON s.contest=r.contest
	UNION ALL SELECT r.user,r.contest,r.rating_after,c.starts_at FROM contest_results r JOIN contests c ON c.id=r.contest
	WHERE r.rating_after IS NOT NULL AND NOT EXISTS(SELECT 1 FROM contest_settings s WHERE s.contest=r.contest);
CREATE TRIGGER IF NOT EXISTS rating_result_changed AFTER UPDATE OF state,result ON jobs
WHEN NEW.kind='submit' AND (OLD.state IS NOT NEW.state OR OLD.result IS NOT NEW.result)
BEGIN
	UPDATE rated_contests SET dirty=1 WHERE contest=(SELECT e.contest FROM contest_jobs cj JOIN contest_entries e ON e.id=cj.entry WHERE cj.job=NEW.id);
END;
CREATE TRIGGER IF NOT EXISTS rating_submission_linked AFTER INSERT ON contest_jobs
WHEN EXISTS(SELECT 1 FROM jobs WHERE id=NEW.job AND kind='submit' AND state='done')
BEGIN
	UPDATE rated_contests SET dirty=1 WHERE contest=(SELECT contest FROM contest_entries WHERE id=NEW.entry);
END;
