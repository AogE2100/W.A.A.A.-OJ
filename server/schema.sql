CREATE TABLE IF NOT EXISTS settings(secret TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS users(
	id INTEGER PRIMARY KEY, name TEXT UNIQUE NOT NULL, password TEXT NOT NULL,
	admin INTEGER DEFAULT 0, author INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS invites(code TEXT PRIMARY KEY);
CREATE TABLE IF NOT EXISTS problems(
	id INTEGER PRIMARY KEY, owner INTEGER REFERENCES users, rev INTEGER NOT NULL,
	draft TEXT NOT NULL, published INTEGER REFERENCES versions, modified_at INTEGER);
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
