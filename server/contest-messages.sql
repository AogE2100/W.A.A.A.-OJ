CREATE TABLE IF NOT EXISTS contest_notices(
	id INTEGER PRIMARY KEY, contest INTEGER NOT NULL REFERENCES contests,
	position INTEGER, title TEXT NOT NULL, body TEXT NOT NULL,
	created INTEGER NOT NULL DEFAULT (unixepoch()),
	FOREIGN KEY(contest,position) REFERENCES contest_problems(contest,position));
CREATE INDEX IF NOT EXISTS contest_notice_list ON contest_notices(contest,id);

CREATE TABLE IF NOT EXISTS contest_questions(
	id INTEGER PRIMARY KEY, contest INTEGER NOT NULL, entry INTEGER NOT NULL,
	position INTEGER, body TEXT NOT NULL, created INTEGER NOT NULL DEFAULT (unixepoch()),
	answer TEXT, answered INTEGER, public_notice INTEGER REFERENCES contest_notices,
	FOREIGN KEY(contest,entry) REFERENCES contest_entries(contest,id),
	FOREIGN KEY(contest,position) REFERENCES contest_problems(contest,position));
CREATE INDEX IF NOT EXISTS contest_question_list ON contest_questions(contest,entry,id);
