#!/usr/bin/env bash
# Exercise the contents of the four release archives outside the build tree.
set -euo pipefail
packages=$(cd "${1:?directory containing the release archives required}" && pwd)
case $(uname -m) in
	x86_64) arch=x64 ;;
	aarch64) arch=arm64 ;;
	*) echo "Unsupported architecture" >&2; exit 1 ;;
esac
work=$(mktemp -d)
trap 'rm -rf "$work"' EXIT
mkdir "$work/full" "$work/split"
cd "$packages"
judge=(catsilicide-*-linux-"$arch".tar.gz)
library=(csitest-*.tar.gz)
[[ ${#judge[@]} == 1 && ${#library[@]} == 1 ]]
for archive in "waaa-linux-$arch.tar.gz" "waaa-oj-linux-$arch.tar.gz" "${judge[0]}" "${library[0]}"; do
	sha256sum -c "$archive.sha256"
done
tar -xf "waaa-linux-$arch.tar.gz" -C "$work/full"
tar -xf "waaa-oj-linux-$arch.tar.gz" -C "$work/split"
cd "$work/split/oj"
OJ_HOME="$work/state" bin/node --input-type=module <<'JS'
import assert from "node:assert/strict";
import {once} from "node:events";
import {app} from "./server/web.ts";
import {db} from "./server/store.ts";
const server = app.listen(0, "127.0.0.1");
await once(server, "listening");
try {
	const base = "http://127.0.0.1:" + server.address().port;
	const home = await fetch(base + "/api/");
	assert.equal((await home.json()).page, "home");
	const index = await (await fetch(base + "/")).text();
	const asset = index.match(/<script\b[^>]*\bsrc=["']([^"']+)["']/i);
	assert.ok(asset);
	assert.match((await fetch(new URL(asset[1], base))).headers.get("content-type"), /javascript/);
	assert.equal(db.prepare("PRAGMA user_version").get().user_version, 1);
} finally {
	server.close();
	db.close();
}
JS
tar -xf "$packages/${library[0]}" -C "$work"
cmake -S "$work/csitest" -B "$work/library-build"
cmake --build "$work/library-build" --parallel 2
(cd "$work/library-build" && ctest --output-on-failure)
[[ ${library[0]} == "csitest-$(<"$work/library-build/project-version.txt").tar.gz" ]]
tar -xf "$packages/${judge[0]}" -C "$work/split"
diff -qr --no-dereference "$work/full" "$work/split"
mkdir "$work/judge-only"
mv "$work/split/judge" "$work/judge-only/"
cd "$work/judge-only"
printf '%s\n' '#include <stdio.h>' 'int main(void){int x; if(scanf("%d",&x)==1) printf("%d",x*x);}' > square.c
printf '7\n' > input
printf '%s\n' '{"mode":"selftest","language":"c","time":1,"memory":128,"source":"square.c","input":"input"}' > request.json
judge/bin/catsilicide request.json result > report.json
"$work/split/oj/bin/node" --input-type=module <<'JS'
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
const report = JSON.parse(readFileSync("report.json","utf8"));
assert.equal(report.verdict, "OK");
assert.equal(readFileSync("result/" + report.outputFile, "utf8"), "49");
JS
echo "PASS 发行包校验、整包与分包内容一致、独立 OJ 建库启动、独立评测包真实编译运行"
