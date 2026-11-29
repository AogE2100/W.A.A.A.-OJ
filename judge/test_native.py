"""Linux integration tests. Requires an installed isolate and a running isolate.service."""
import os
import json
from pathlib import Path
import subprocess
import sys
import sqlite3
import tempfile
import unittest

BINARY = Path(sys.argv.pop(1)).resolve()
TESTLIB = Path(__file__).resolve().parents[1] / "vendor" / "testlib"


class JudgeTests(unittest.TestCase):
	def setUp(self):
		temp = tempfile.TemporaryDirectory()
		self.addCleanup(temp.cleanup)
		self.work = Path(temp.name)

	def write(self, name, value):
		path = self.work / name
		path.write_text(value)
		return str(path)

	def execute(self, request, expected_je=False):
		root = self.work / "results"
		manifest = self.write("job.json", json.dumps(request))
		run = subprocess.run([BINARY, manifest, root], capture_output=True, text=True, timeout=150)
		report = json.loads(run.stdout)
		if report.get("verdict") == "JE" and not expected_je:
			logs = [(str(p.relative_to(root)), p.read_bytes()[:1024])
				for p in root.rglob("*") if p.is_file() and p.name in {"stderr", "init.err", "meta"}]
			self.fail(f"unexpected JE: {report}, logs: {logs}")
		return report

	def test_selftest(self):
		request = {
			"mode": "selftest", "language": "c", "time": 1, "memory": 128,
			"source": self.write("prog.c", '#include <stdio.h>\nint main(){int n; scanf("%d",&n); printf("%d",n*n); }'),
			"input": self.write("input", "9\n"),
		}
		report = self.execute(request)
		self.assertEqual(report["verdict"], "OK", report)
		self.assertEqual((self.work / "results" / report["outputFile"]).read_bytes(), b"81")
		self.assertGreaterEqual(report["run"]["memoryKiB"], 0)

	def test_batch_first_failure(self):
		request = {
			"mode": "batch", "language": "cpp", "time": 1, "memory": 128,
			"source": self.write("prog.cpp", '#include <iostream>\nint main(){std::cout << "yes";}'),
			"checker": str(TESTLIB / "checkers" / "yesno.cpp"),
			"testlib": str(TESTLIB / "testlib.h"),
			"cases": {k: {"input": self.write(k + ".in", ""), "answer": self.write(k + ".ans", ans)}
				for k, ans in [("c", "YES"), ("a", "YES"), ("b", "NO")]},
		}
		report = self.execute(request)
		self.assertEqual(report["verdict"], "WA", report)
		self.assertNotIn("failedCase",report)
		self.assertFalse(report["showPerformance"])
		self.assertEqual([(p["id"], p["verdict"]) for p in report["cases"]],
			[("a", "AC"), ("b", "WA"), ("c", "SKIPPED")])


	def test_numeric_order_and_contest_performance_override(self):
		request = {
			"mode": "batch", "language": "c", "time": 1, "memory": 64,
			"source": self.write("s.c", "int main(){}"), "testlib": str(TESTLIB / "testlib.h"),
			"checker": str(TESTLIB / "checkers/lcmp.cpp"), "caseOrder": ["2","10"],
			"cases": {k: {"input": self.write(k+".in",""), "answer": self.write(k+".ans","1")} for k in ["10","2"]},
			"policy": self.write("policy.yaml","evaluation:\n    stop: first-failure\nfeedback:\n    showPerformance: true")
		}
		report = self.execute(request)
		self.assertTrue(report["showPerformance"])
		self.assertEqual([(p["id"],p["verdict"]) for p in report["cases"]],[("2","WA"),("10","SKIPPED")])
		self.assertGreaterEqual(report["cases"][0]["run"]["cpuSeconds"], 0)
		self.assertGreaterEqual(report["cases"][0]["run"]["memoryKiB"], 0)

	def test_timeout_feedback_uses_case_id(self):
		request = {
			"mode": "batch", "language": "c", "time": 0.2, "memory": 64,
			"source": self.write("s.c", '#include <stdio.h>\nint main(){if(getchar()==55){for(;;){}} puts("ok");}'),
			"checker": str(TESTLIB / "checkers/lcmp.cpp"), "testlib": str(TESTLIB / "testlib.h"),
			"cases": {key: {"input": self.write(key + ".in", key), "answer": self.write(key + ".ans", "ok")}
				for key in ["2", "7", "8"]},
		}
		for enabled in [False, True]:
			with self.subTest(enabled=enabled):
				request["policy"] = self.write("policy.yaml",
					"evaluation:\n    stop: first-failure\nfeedback:\n    showFailedCase: " + str(enabled).lower())
				report = self.execute(request)
				self.assertEqual(report["verdict"], "TLE")
				if enabled:
					self.assertEqual(report["failedCase"], "7")
				else:
					self.assertNotIn("failedCase", report)
				(self.work / "results").rename(self.work / str(enabled))

	def test_interactive(self):
		interactor = '#include "testlib.h"\n#include <iostream>\nint main(int c,char**v){registerInteraction(c,v);std::cout<<inf.readInt()<<std::endl;tout<<ouf.readInt()<<std::endl;quitf(_ok,"done");}'
		request = {"mode":"batch","language":"c","time":1,"memory":128,
			"source":self.write("s.c",'#include <stdio.h>\nint main(){int x;if(scanf("%d",&x)==1)printf("%d",2*x);}'),
			"interactor":self.write("i.cpp",interactor),"checker":str(TESTLIB/"checkers/lcmp.cpp"),
			"testlib":str(TESTLIB/"testlib.h"),
			"cases":{"1":{"input":self.write("i","21"),"answer":self.write("a","42")}}}
		report = self.execute(request)
		self.assertEqual(report["verdict"],"AC",report)
		self.assertEqual((self.work/"results/case-0/contestant.stdout").read_bytes(),b"42")

	def test_named_sources(self):
		programs = {
			"cpp": [("solve.cc", '#include "util.hpp"\n#include <cstdio>\nint main(){printf("%d",value());}'), ("util.hpp", "int value();"), ("util.cpp", "int value(){return 42;}")],
			"c": [("solve.c", '#include "util.h"\n#include <stdio.h>\nint main(){printf("%d",value());}'), ("util.h", "int value(void);"), ("util.c", "int value(void){return 42;}")],
			"python3": [("solve.py", "from util import value\nprint(value,end='')"), ("util.py", "value=42")],
			"java": [("Solve.java", "public class Solve {public static void main(String[] a){System.out.print(Util.value);}}"), ("Util.java", "class Util {static int value=42;}")],
			"kotlin": [("solve.kt", "fun main(){ print(value) }"), ("util.kt", "val value=42")],
		}
		for lang, sources in programs.items():
			with self.subTest(lang=lang):
				files = [{"name": name, "path": self.write(name, code)} for name,code in sources]
				report = self.execute({"mode":"selftest","language":lang,"time":3,"memory":256,"files":files,"input":self.write("input","")})
				dir = (self.work/"results").rename(self.work/lang)
				self.assertEqual(report["verdict"], "OK", report)
				self.assertEqual((dir/report["outputFile"]).read_bytes(), b"42")

	def test_answer_program(self):
		request={"mode":"batch","answerProgram":True,"language":"c","time":1,"memory":64,
			"source":self.write("s.c",'#include <stdio.h>\nint main(int c,char**v){puts(v[1]);}'),
			"checker":str(TESTLIB/"checkers/lcmp.cpp"),"testlib":str(TESTLIB/"testlib.h"),
			"cases":{k:{"input":self.write(k+".in",""),"answer":self.write(k+".ans",k)} for k in ("A","B")}}
		self.assertEqual(self.execute(request)["verdict"],"AC")

	def test_communication(self):
		manager = r"""#include "testlib.h"
#include <unistd.h>
#include <cstdio>
int main(int argc, char** argv) {
	registerInteraction(argc,argv);
	std::cout << 6 << std::endl;
	FILE* second = fdopen(4,"w");
	fprintf(second,"8\n"); fflush(second);
	int a = ouf.readInt();
	FILE* reply = fdopen(3,"r");
	int b;
	if (fscanf(reply,"%d",&b)!=1) quitf(_fail,"role 1");
	tout << a+b;
	quitf(_ok,"received");
}"""
		request = {"mode":"batch","roles":2,"language":"c","time":2,"memory":128,
			"source":self.write("s.c",'#include <stdio.h>\nint main(int c,char**v){int x;scanf("%d",&x);printf("%d",x+v[1][0]-48);}'),
			"interactor":self.write("manager.cpp",manager),"checker":str(TESTLIB/"checkers/lcmp.cpp"),
			"testlib":str(TESTLIB/"testlib.h"),"cases":{"one":{"input":self.write("i",""),"answer":self.write("a","15")}}}
		report = self.execute(request)
		self.assertEqual(report["verdict"],"AC",report)
		self.assertEqual(len(report["cases"][0]["roles"]),2)

	def test_multiple_passes(self):
		request = {"mode":"batch","passes":2,"language":"c","time":1,"memory":128,
			"source":self.write("s.c",'#include <stdio.h>\nint main(int c,char**v){int x;scanf("%d",&x);printf("%d",x+v[1][0]-48);}'),
			"checker":self.write("multi.cpp",'#include "testlib.h"\n#include <fstream>\nint main(int c,char**v){registerTestlibCmd(c,v);int x=ouf.readInt();if(x==5){std::ofstream("feedback/nextpass.in")<<x; quitf(_ok,"again");}quitf(x==ans.readInt()?_ok:_wa,"end");}'),"testlib":str(TESTLIB/"testlib.h"),
			"cases":{"1":{"input":self.write("i","4"),"answer":self.write("a","7")}}}
		report = self.execute(request)
		self.assertEqual(report["verdict"],"AC",report)
		self.assertEqual(len(report["cases"][0]["passes"]),2)

	def test_large_dataset(self):
		# Sparse files exercise 64-bit sizes and actual last-byte reads without reserving 20 GiB.
		data = {}
		for n,size in enumerate([8<<30,8<<30,4<<30]+[0]*197):
			f = self.work / f"case{n}"
			with f.open("wb") as out:
				if size:
					out.seek(size-1)
					out.write(b"Z")
			data[str(n)]={"input":str(f),"answer":self.write(f"answer{n}", "Z" if size else "E")}
		request = {"mode":"batch","language":"c","time":1,"memory":64,
			"source":self.write("main.c",'#include <stdio.h>\nint main(){int c=fseek(stdin,-1,SEEK_END)?EOF:getchar();putchar(c==EOF?69:c);}'),
			"checker":str(TESTLIB/"checkers/lcmp.cpp"),"testlib":str(TESTLIB/"testlib.h"),"cases":data}
		report = self.execute(request)
		self.assertEqual(report["verdict"],"AC")
		self.assertEqual(len(report["cases"]),200)

	def test_judge_errors_and_limits(self):
		empty=self.write("empty","")
		request={"mode":"batch","language":"c","time":0.1,"wall":0.6,"memory":64,
			"source":self.write("main.c","int main(){}"),
			"checker":self.write("fail.cpp",'#include "testlib.h"\nint main(int c,char**v){registerTestlibCmd(c,v);quitf(_fail,"bad data");}'),
			"testlib":str(TESTLIB/"testlib.h"),"policy":str(Path(__file__).parent.resolve()/"presets/oi.yaml"),
			"cases":{"a":{"input":empty,"answer":empty}}}
		report=self.execute(request,True)
		self.assertEqual(report["verdict"],"JE")
		self.assertNotIn("scoring",report)
		(self.work/"results").rename(self.work/"failed-checker")
		request["mode"]="selftest"; request["input"]=empty; request["outputKiB"]=4
		for name,code in [
			("TLE","int main(){for(;;){}}"),("RE","int main(){return 2;}"),("CE","invalid"),
			("OLE",'#include <stdio.h>\nint main(){for(int i=0;i<20000;i++)putchar(65);}'),
			("MLE",'#include <stdlib.h>\n#include <string.h>\nint main(){volatile char *x=malloc(256u<<20);for(int i=0;i<(256<<20);i+=4096)x[i]=1;}'),
		]:
			request["source"]=self.write("main.c",code)
			report=self.execute(request)
			self.assertEqual(report["verdict"],name,report)
			(self.work/"results").rename(self.work/name)

	def test_interactive_wait(self):
		request={"mode":"batch","time":0.3,"wall":0.6,"memory":64,"language":"c",
			"source":self.write("s.c",'#include <stdio.h>\nint main(){return getchar()==EOF;}'),
			"interactor":self.write("i.cpp",'#include "testlib.h"\nint main(int c,char**v){registerInteraction(c,v);ouf.readInt();quitf(_ok,"end");}'),
			"checker":str(TESTLIB/"checkers/lcmp.cpp"),"testlib":str(TESTLIB/"testlib.h"),
			"cases":{"a":{"input":self.write("i",""),"answer":self.write("a","")}}}
		report=self.execute(request,True)
		self.assertEqual(report["verdict"],"JE",report)
		self.assertLess(report["cases"][0]["run"]["cpuSeconds"],0.3)

	def test_other_languages(self):
		programs = {
			"java": 'public class Main {public static void main(String[] a) {System.out.print("ok");}}',
			"kotlin": 'fun main() { print("ok") }',
			"python3": 'print("ok",end="")',
		}
		for lang, source in programs.items():
			with self.subTest(lang=lang):
				request = {"mode":"selftest","language":lang,"time":3,"memory":256,
					"source": self.write("source",source),"input":self.write("input","")}
				report = self.execute(request)
				run_dir = self.work/"results"
				try:
					self.assertEqual(report["verdict"],"OK", (
						report, (run_dir/"compile/stderr").read_text(), (run_dir/"compile/stdout").read_text(),
						(run_dir/"run/stderr").read_text() if (run_dir/"run/stderr").exists() else ""))
					self.assertEqual((run_dir/report["outputFile"]).read_text(),"ok")
				finally:
					run_dir.rename(self.work/lang)

	def test_multilingual_author_programs(self):
		draft = {
			"default": "en", "en": {"title": "Echo", "body": "Echo one integer."},
			"time": 3, "memory": 256,
			"cases": {"seed": {"source": "generated", "generator": "gen", "args": [], "seed": "42"}},
			"programs": {
				"gen": {"role": "generator", "language": "python3", "code": "import sys\nassert sys.version_info[:3] == (3,9,18) and sys.pypy_version_info[:3] == (7,3,15)\nprint(sys.argv[1])"},
				"validator": {"role": "validator", "language": "c", "code": '#include <stdio.h>\n#if __GNUC__ != 13 || __GNUC_MINOR__ != 2 || __GNUC_PATCHLEVEL__ != 0 || defined(__STRICT_ANSI__) || __STDC_VERSION__ != 201112L\n#error Wrong C toolchain\n#endif\nint main(void){int n;return scanf("%d",&n)!=1||n!=42;}'},
				"main": {"role": "main", "language": "java", "code": "public class Main {public static void main(String[] a){if(!Runtime.version().toString().startsWith(\"21.0.4+\"))throw new Error();System.out.println(new java.util.Scanner(System.in).nextInt());}}"},
				"other": {"role": "AC", "language": "kotlin", "code": "fun main(){check(KotlinVersion.CURRENT == KotlinVersion(1,9,24));println(readLine()!!)}"},
				"wrong": {"role": "WA", "language": "cpp", "code": '#include <iostream>\n#if __GNUC__ != 13 || __GNUC_MINOR__ != 2 || __GNUC_PATCHLEVEL__ != 0 || defined(__STRICT_ANSI__) || __cplusplus != 202002L\n#error Wrong C++ toolchain\n#endif\nint main(){std::cout<<0;}'},
			},
		}
		with sqlite3.connect(self.work / "oj.sqlite") as db:
			db.executescript((TESTLIB.parents[1] / "server/schema.sql").read_text())
			db.execute("INSERT INTO jobs(kind,rev,payload) VALUES ('verify',1,?)", (json.dumps(draft),))
			db.commit()
			subprocess.run([BINARY, "worker-once", self.work, TESTLIB], check=True, timeout=150)
			report = json.loads(db.execute("SELECT result FROM jobs").fetchone()[0])
			self.assertTrue(report.get("passed"), report)
			verified = json.loads(db.execute("SELECT verified FROM jobs").fetchone()[0])
			self.assertEqual(verified["authorToolchain"], "waaa-author-1")

	def test_verify_reports_missing_materials_before_compiling(self):
		draft = {
			"default": "en", "en": {}, "zh": {"title": "标题", "body": "正文"},
			"samples": [{"input": "2", "output": "4"}], "cases": {}, "programs": {},
			"time": 1, "memory": 128,
		}
		with sqlite3.connect(self.work / "oj.sqlite") as db:
			db.executescript((TESTLIB.parents[1] / "server/schema.sql").read_text())

			def verify():
				job = db.execute("INSERT INTO jobs(kind,rev,payload) VALUES('verify',1,?)", (json.dumps(draft),)).lastrowid
				db.commit()
				subprocess.run([BINARY, "worker-once", self.work, TESTLIB], check=True, timeout=90)
				return json.loads(db.execute("SELECT result FROM jobs WHERE id=?", (job,)).fetchone()[0])

			first = verify()
			self.assertFalse(first["passed"])
			self.assertCountEqual([r["expected"] for r in first["rows"]], [
				"标题", "题目描述", "至少一个评测测试点", "输入校验器", "主标程", "至少一份预期失败或部分分的参考解",
			])
			self.assertTrue(all("English" in r["detail"] for r in first["rows"] if r["program"] == "题面"))
			draft["en"]["title"] = "Square"
			draft["submissionType"] = "answers"
			draft["cases"]["1"] = {"source": "manual", "in": "2", "out": "4"}
			self.assertCountEqual([r["expected"] for r in verify()["rows"]], ["题目描述", "输入校验器"])
			del draft["submissionType"]
			draft["en"]["body"] = "Square the integer."
			draft["programs"] = {
				"main": {"role": "main", "language": "cpp", "code": "#include <bits/stdc++.h>\nint main(){int n;std::cin>>n;std::cout<<n*n;}"},
				"wrong": {"role": "WA", "language": "c", "code": "int main(){}"},
				"validator": {"role": "validator", "language": "c", "code": "int main(){}"},
			}
			result = verify()
			self.assertTrue(result["passed"], result)
			draft["programs"]["main"]["code"] = "#include <missing_test_header.hpp>\nint main(){}"
			failed = verify()
			self.assertFalse(failed["passed"])
			row, = failed["rows"]
			self.assertEqual((row["program"], row["point"]), ("main", "编译"))
			self.assertIn("missing_test_header.hpp", row["detail"])

	def test_trial_runs_all_solutions_on_one_point(self):
		draft = {
			"default": "en", "en": {}, "time": 1, "memory": 64,
			"cases": {"1": {"source": "manual", "in": "1"}, "2": {"source": "manual", "in": "2"}},
			"trialPoint": "2", "trialSolution": "main",
			"programs": {
				"main": {"role": "main", "language": "c", "code": '#include <stdio.h>\nint main(){puts("2");}'},
				"validator": {"role": "validator", "language": "c", "code": "int main(){}"},
				"wrong": {"role": "WA", "language": "c", "code": '#include <stdio.h>\nint main(){puts("0");}'},
			},
		}
		with sqlite3.connect(self.work / "oj.sqlite") as db:
			db.executescript((TESTLIB.parents[1] / "server/schema.sql").read_text())
			db.execute("INSERT INTO jobs(kind,rev,payload) VALUES('trial',1,?)", (json.dumps(draft),))
			db.commit()
			subprocess.run([BINARY, "worker-once", self.work, TESTLIB], check=True, timeout=90)
			report = json.loads(db.execute("SELECT result FROM jobs").fetchone()[0])
			self.assertCountEqual([(r["point"], r["program"], r["actual"]) for r in report["rows"]],
				[("2", "main", "AC"), ("2", "wrong", "WA")])

	def test_expected_wa_requires_a_wrong_answer(self):
		draft = {
			"default": "en", "en": {"title": "Echo", "body": "Echo."}, "time": 1, "memory": 64,
			"cases": {"1": {"source": "upload", "in": "1", "out": "1"}},
			"programs": {
				"main": {"role": "main", "language": "c", "code": '#include <stdio.h>\nint main(){puts("1");}'},
				"validator": {"role": "validator", "language": "c", "code": "int main(){}"},
			},
			"checker": {"kind": "custom", "code": '#include "testlib.h"\nint main(int c,char**v){registerTestlibCmd(c,v); if(ouf.readInt()==2)quitf(_fail,"checker failure"); quitf(_ok,"ok");}'},
		}
		with sqlite3.connect(self.work/"oj.sqlite") as db:
			db.executescript((TESTLIB.parents[1]/"server/schema.sql").read_text())
			for point, expected, source in [
				("编译", "RE", "invalid"), ("1", "RE", "int main(){return 1;}"), ("1", "TLE", "int main(){for(;;){}}"),
				("1", "JE", '#include <stdio.h>\nint main(){puts("2");}'),
				("1", "OLE", '#include <stdio.h>\nint main(){for(;;)putchar(65);}'),
			]:
				with self.subTest(point=point, expected=expected):
					draft["programs"]["wrong"] = {"role":"WA", "language":"c", "code":source}
					job = db.execute("INSERT INTO jobs(kind,rev,payload) VALUES('verify',1,?)",(json.dumps(draft),)).lastrowid
					db.commit()
					subprocess.run([BINARY,"worker-once",self.work,TESTLIB],check=True,timeout=90)
					result,snapshot = db.execute("SELECT result,verified FROM jobs WHERE id=?",(job,)).fetchone()
					report = json.loads(result)
					self.assertFalse(report["passed"],report)
					self.assertIsNone(snapshot)
					actual = [(r["program"], r["point"], r["actual"]) for r in report["rows"]]
					self.assertIn(("wrong", point, expected), actual, report)

	def test_pending_studio_point_lifetime(self):
		ref = "1/pending"
		point = self.work / "points" / ref
		point.parent.mkdir(parents=True)
		point.write_text("pending input")
		with sqlite3.connect(self.work / "oj.sqlite") as db:
			db.executescript((TESTLIB.parents[1] / "server/schema.sql").read_text())
			draft = json.dumps({"cases": {"1": {"inFile": ref}}})
			db.execute("INSERT INTO studio_stages VALUES('stage',1,1,1,?,unixepoch()+86400)", (draft,))
			db.execute("INSERT INTO point_files(ref) VALUES(?)", (ref,))
			db.commit()
			command = [BINARY, "worker-once", self.work, TESTLIB]
			subprocess.run(command, check=True)
			self.assertTrue(point.is_file())
			db.execute("UPDATE studio_stages SET expires=0")
			db.commit()
			subprocess.run(command, check=True)
			self.assertFalse(point.exists())

	def test_output_file_replay_and_expiry(self):
		ref = "1/" + "b" * 32
		path = self.work / "points" / ref
		path.parent.mkdir(parents=True)
		path.write_bytes(b"42\n")
		manifest = {"submissionType":"answers","authorToolchain":"waaa-author-1","programs":{},
			"cases":{"one":{"source":"upload","in":"public","out":"42\n"}}}
		with sqlite3.connect(self.work/"oj.sqlite") as db:
			db.executescript((TESTLIB.parents[1]/"server/schema.sql").read_text())
			report = db.execute("INSERT INTO jobs(kind,problem,rev,payload,state,verified) VALUES('verify',1,1,?,'done',?)",(json.dumps(manifest),json.dumps(manifest))).lastrowid
			db.execute("INSERT INTO versions(id,problem,rev,data,report) VALUES(1,1,1,?,?)",(json.dumps(manifest),report))
			db.execute("INSERT INTO point_files(ref) VALUES(?)",(ref,))
			db.execute("INSERT INTO jobs(kind,problem,rev,version,payload) VALUES('submit',1,1,1,?)",
				(json.dumps({"answers":{"one":{"outFile":ref}}}),))
			db.commit()
			command = [BINARY,"worker-once",self.work,TESTLIB]
			env = dict(os.environ, OJ_RETENTION_DAYS="0")
			subprocess.run(command,env=env,check=True)
			result = json.loads(db.execute("SELECT result FROM jobs WHERE kind='submit'").fetchone()[0])
			self.assertEqual(result["verdict"], "AC", result)
			self.assertNotIn("compile",result)
			saved = next((self.work/"artifacts").glob("judgement-*"))
			replay = subprocess.run([BINARY,saved/"request.json",self.work/"replay"],capture_output=True,check=True)
			self.assertEqual(json.loads(replay.stdout)["verdict"],"AC")
			subprocess.run(command,env=env,check=True)
			self.assertFalse(path.exists())
			self.assertEqual(db.execute("SELECT payload FROM jobs WHERE kind='submit'").fetchone()[0], "null")

	def test_worker(self):
		db = sqlite3.connect(self.work/"oj.sqlite")
		db.executescript((TESTLIB.parents[1]/"server/schema.sql").read_text())
		payload = json.dumps({"language":"c","source":'int main(){return 0;}','input':''})
		db.execute("INSERT INTO jobs(kind,rev,payload) VALUES ('selftest',1,?)",(payload,))
		db.commit()
		subprocess.run([BINARY,"worker-once",self.work,TESTLIB],check=True,timeout=60)
		job = db.execute("SELECT state,result FROM jobs").fetchone()
		self.assertEqual(job[0],"done")
		self.assertEqual(json.loads(job[1])["verdict"],"OK")
		self.assertEqual(db.execute("SELECT count(*) FROM judgements WHERE current=1 AND result=?", (job[1],)).fetchone()[0],1)
		saved = next((self.work/"artifacts").glob("judgement-*"))
		saved = saved.rename(self.work/"moved")
		replay = subprocess.run([BINARY,saved/"request.json",self.work/"replay"],check=True,capture_output=True)
		self.assertEqual(json.loads(replay.stdout)["verdict"],"OK")
		db.close()

	def test_contest_version_survives_cleanup(self):
		with sqlite3.connect(self.work/"oj.sqlite") as db:
			db.executescript((TESTLIB.parents[1]/"server/schema.sql").read_text())
			db.execute("INSERT INTO problems(id,rev,draft) VALUES(1,1,'{}')")
			for rev in [1,2]:
				report = db.execute("INSERT INTO jobs(kind,problem,rev,payload,state,verified) VALUES('verify',1,?,'{}','done','{}')",(rev,)).lastrowid
				db.execute("INSERT INTO versions(id,problem,rev,data,report) VALUES(?,1,?,'{}',?)",(rev,rev,report))
			db.execute("INSERT INTO contests(id,name,starts_at) VALUES(1,'test',0)")
			db.execute("INSERT INTO contest_problems(contest,problem,version,position) VALUES(1,1,1,0)")
			db.commit()
			subprocess.run([BINARY,"worker-once",self.work,TESTLIB],check=True,timeout=60)
			self.assertEqual(db.execute("SELECT id FROM versions").fetchall(), [(1,)])

	def test_worker_refuses_unknown_database_before_recovery(self):
		with sqlite3.connect(self.work / "oj.sqlite") as db:
			db.executescript((TESTLIB.parents[1] / "server/schema.sql").read_text())
			db.execute("INSERT INTO jobs(kind,rev,payload,state) VALUES('selftest',1,'{}','running')")
			for version in (0, 2):
				with self.subTest(version=version):
					db.execute(f"PRAGMA user_version={version}")
					db.commit()
					attempt = subprocess.run([BINARY, "worker-once", self.work, TESTLIB],
						capture_output=True, text=True, timeout=10)
					self.assertNotEqual(attempt.returncode, 0)
					diagnostic = json.loads(attempt.stdout)
					self.assertEqual(diagnostic["verdict"], "JE")
					self.assertEqual(db.execute("PRAGMA user_version").fetchone(), (version,))
					self.assertEqual(db.execute("SELECT state,result FROM jobs").fetchall(), [("running", None)])
					self.assertEqual(db.execute("SELECT current,state FROM judgements").fetchall(), [(1, "running")])

	def test_interruption_and_expiry(self):
		db = sqlite3.connect(self.work/"oj.sqlite")
		db.executescript((TESTLIB.parents[1]/"server/schema.sql").read_text())
		payload = json.dumps({"language":"c","source":"int main(){}","input":"private"})
		db.execute("INSERT INTO jobs(kind,rev,payload,state) VALUES('selftest',1,?,'running')",(payload,))
		created = db.execute("SELECT created FROM jobs").fetchone()[0]
		db.commit()
		command = [BINARY,"worker-once",self.work,TESTLIB]
		env = dict(os.environ,OJ_RETENTION_DAYS="0")
		subprocess.run(command,check=True,env=env)
		rows = db.execute("SELECT current,json_extract(result,'$.verdict') FROM judgements ORDER BY id").fetchall()
		self.assertEqual(rows,[(0,"JE"),(1,"OK")])
		subprocess.run(command,check=True,env=env)
		self.assertEqual(db.execute("SELECT payload,created FROM jobs").fetchone(),("null",created))
		self.assertFalse(list((self.work/"artifacts").iterdir()))
		self.assertNotIn("output",json.loads(db.execute("SELECT result FROM jobs").fetchone()[0]))
		db.close()

	def test_numeric_checker_and_groups(self):
		request = {
			"mode": "batch", "language": "c", "time": 1, "memory": 128,
			"source": self.write("prog.c", "int main() {}"),
			"checker": self.write("chk.cpp", '#include "testlib.h"\nint main(int argc,char** argv){registerTestlibCmd(argc,argv); quitp(inf.readInt()/10.0); }'),
			"testlib": str(TESTLIB / "testlib.h"),
			"policy": str(Path(__file__).parent.resolve() / "presets/oi.yaml"),
			"cases": {k: {"input": self.write(k+".in", n), "answer": self.write(k+".ans", "")}
				for k,n in [("a","5"),("b","10")]},
		}
		report = self.execute(request)
		self.assertEqual(report["scoring"]["score"], 75)
		self.assertEqual(report["cases"][0]["checker"]["points"], 0.5)


if __name__ == "__main__":
	unittest.main()
