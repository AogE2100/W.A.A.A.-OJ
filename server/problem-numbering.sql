CREATE UNIQUE INDEX IF NOT EXISTS problems_number ON problems(number);
-- DB MIGRATION：更新已有站点的分号规则，保留已分配的题号。
DROP TRIGGER IF EXISTS number_published_problem;
DROP TRIGGER IF EXISTS number_contest_problem;
CREATE TRIGGER number_published_problem AFTER UPDATE OF published ON problems
WHEN NEW.number IS NULL AND NEW.published IS NOT NULL
BEGIN
	UPDATE problems SET number=(SELECT coalesce(max(number)+1,1000) FROM problems WHERE number>=1000) WHERE id=NEW.id;
END;
CREATE TRIGGER number_contest_problem AFTER INSERT ON contest_problems
BEGIN
	UPDATE problems SET number=(SELECT coalesce(max(number)+1,1000) FROM problems WHERE number>=1000)
	WHERE id=NEW.problem AND number IS NULL;
END;
