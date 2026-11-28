#!/usr/bin/env bash
# Runs on the host, inside a fresh release directory owned by the deploy account.
set -euo pipefail
umask 022
base=/var/www/oj
release=$(pwd -P)
[[ "$release" == "$base"/releases/build.* ]]
sha256sum -c waaa-linux-x64.tar.gz.sha256
tar --no-same-owner -xzf waaa-linux-x64.tar.gz
chmod 755 "$release"
command -v isolate >/dev/null
systemctl is-active --quiet isolate.service
test -x /usr/local/lib/waaa-author-1/gcc/g++
test -x /usr/local/lib/waaa-jdk-17.0.17/bin/javac
old=$(readlink -e "$base/current" || true)
switch_to() {
	ln -s "$1" "$release/next"
	mv -Tf "$release/next" "$base/current"
}
restart() {
	sudo -n systemctl restart waaa-web.service waaa-judge.service
}
switch_to "$release"
if restart && curl -fsS --retry 12 --retry-connrefused --retry-delay 1 http://127.0.0.1:18080/api/home >/dev/null && systemctl is-active --quiet waaa-judge.service; then
	exit 0
fi
if [[ -n "$old" && -d "$old/oj" ]]; then
	switch_to "$old"
	restart
fi
exit 1
