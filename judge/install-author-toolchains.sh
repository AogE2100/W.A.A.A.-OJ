#!/usr/bin/env bash
# Ubuntu 24.04 (amd64 or arm64). Install alongside the system compilers.
set -euo pipefail
prefix=/usr/local/lib/waaa-author-1
if [[ -e "$prefix" ]]; then
	echo "$prefix already exists; leaving the installation in place."
	exit 0
fi
case "$(dpkg --print-architecture)" in
	arm64) triple=aarch64-linux-gnu; jarch=aarch64; parch=aarch64
		jsha=d768eecddd7a515711659e02caef8516b7b7177fa34880a56398fd9822593a79
		psha=03e35fcba290454bb0ccf7ee57fb42d1e63108d10d593776a382c0a2fe355de0 ;;
	amd64) triple=x86_64-linux-gnu; jarch=x64; parch=linux64
		jsha=51fb4d03a4429c39d397d3a03a779077159317616550e4e71624c9843083e7b9
		psha=f062be307200bde434817e1620cebc13f563d6ab25309442c5f4d0f0d68f0912 ;;
	*) echo "Unsupported architecture" >&2; exit 1 ;;
esac
stage=$(mktemp -d /usr/local/lib/.waaa-author-1.XXXXXX)
trap 'rm -rf -- "$stage"' EXIT
mkdir -p "$stage/download" "$stage/tools/"{gcc,jdk,pypy}
cd "$stage/download"
fetch() {
	curl -fL --retry 3 --output "$1" "$2"
	echo "$3  $1" | sha256sum --check -
}
# apt verifies the packages against the signed Noble release index.
gccver=13.2.0-23ubuntu4
package_triple=${triple//_/-}
packages=()
for package in "gcc-13-$package_triple" "g++-13-$package_triple" "cpp-13-$package_triple" libgcc-13-dev libstdc++-13-dev; do
	packages+=("$package=$gccver")
done
apt-get download "${packages[@]}"
for package in ./*.deb; do dpkg-deb -x "$package" "$stage/tools/gcc"; done
for cc in gcc g++; do
	ln -s "usr/bin/$triple-$cc-13" "$stage/tools/gcc/$cc"
	test "$("$stage/tools/gcc/$cc" -dumpfullversion)" = 13.2.0
done
fetch jdk.tgz "https://github.com/adoptium/temurin21-binaries/releases/download/jdk-21.0.4%2B7/OpenJDK21U-jdk_${jarch}_linux_hotspot_21.0.4_7.tar.gz" "$jsha"
tar -xzf jdk.tgz -C "$stage/tools/jdk" --strip-components=1
fetch kotlin.zip "https://github.com/JetBrains/kotlin/releases/download/v1.9.24/kotlin-compiler-1.9.24.zip" eb7b68e01029fa67bc8d060ee54c12018f2c60ddc438cf21db14517229aa693b
unzip -q kotlin.zip -d "$stage/tools"
fetch pypy.tbz "https://downloads.python.org/pypy/pypy3.9-v7.3.15-$parch.tar.bz2" "$psha"
tar -xjf pypy.tbz -C "$stage/tools/pypy" --strip-components=1
test "$("$stage/tools/jdk/bin/javac" -version)" = 'javac 21.0.4'
JAVA_HOME="$stage/tools/jdk" "$stage/tools/kotlinc/bin/kotlinc" -version 2>&1 | grep -F 'kotlinc-jvm 1.9.24'
"$stage/tools/pypy/bin/pypy3" -c 'import sys; assert sys.version_info[:3] == (3,9,18) and sys.pypy_version_info[:3] == (7,3,15)'
chown -R root:root "$stage/tools"
chmod -R go-w "$stage/tools"
mv -T "$stage/tools" "$prefix"
