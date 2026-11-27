#!/usr/bin/env bash
# Install the World Finals tools and the additional contestant JDK side by side.
set -euo pipefail
bash "$(dirname "$0")/install-author-toolchains.sh"
prefix=/usr/local/lib/waaa-jdk-17.0.17
if [[ -d "$prefix" ]]; then
	test "$("$prefix/bin/javac" -version)" = 'javac 17.0.17'
	exit 0
fi
case "$(dpkg --print-architecture)" in
	amd64) arch=x64; sha=992f96e7995075ac7636bb1a8de52b0c61d71ed3137fafc979ab96b4ab78dd75 ;;
	arm64) arch=aarch64; sha=dc29ca6d35beb4419b4b00419b8a3dfbf5ae551e1ae2b046b516d9a579d04533 ;;
	*) echo "Unsupported architecture" >&2; exit 1 ;;
esac
stage=$(mktemp -d /usr/local/lib/.waaa-jdk17.XXXXXX)
trap 'rm -rf -- "$stage"' EXIT
cd "$stage"
curl -fL --retry 3 -o jdk.tar.gz "https://github.com/adoptium/temurin17-binaries/releases/download/jdk-17.0.17%2B10/OpenJDK17U-jdk_${arch}_linux_hotspot_17.0.17_10.tar.gz"
echo "$sha  jdk.tar.gz" | sha256sum --check -
mkdir jdk
tar --no-same-owner -xzf jdk.tar.gz -C jdk --strip-components=1
test "$(jdk/bin/javac -version)" = 'javac 17.0.17'
chmod -R go-w jdk
mv -T jdk "$prefix"
