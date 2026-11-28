# 发布与部署

推送 `v1.2.3` 这类稳定版本标签会构建、测试并发布 Ubuntu 24.04 x86-64 整套运行包。`v1.2.3-split` 进入分包工作流，同一次构建会额外生成独立 OJ 包和独立评测包。为一次发布任选其中一种标签。两种入口共用发布逻辑，各创建一条与标签同名的 GitHub Release，随后部署同一份整套产物。部署失败可以在 Actions 中重试失败的作业。校验文件与包一同发布。

## 使用发布包

在下载目录用 `sha256sum -c 文件名.tar.gz.sha256` 校验，用 `tar -xzf 文件名.tar.gz` 解包。

- `waaa-linux-x64.tar.gz` 包含 `oj/` 和 `judge/`。Web 和 worker 需要能访问同一个本地 SQLite 数据目录与测试文件。
- `waaa-oj-linux-x64.tar.gz` 包含 Vue 构建结果、业务服务、Node 和生产依赖。运行 `OJ_HOME="$PWD/data" oj/bin/node oj/server/web.ts`，默认监听 127.0.0.1:8080。使用相同的 OJ_HOME 运行 `oj/bin/node oj/server/admin.ts 用户名` 可授予管理员权限。已有账号保留原密码，新账号从标准输入设置密码。单开 Web 可用题库及业务页面，评测作业等待 worker。
- `catsilicide-linux-x64.tar.gz` 包含原生程序、testlib、评分模板及工具链安装脚本。独立评测可运行 `judge/bin/catsilicide request.json 新的结果目录`。与 Web 配合时运行 `judge/bin/catsilicide worker "$PWD/data" "$PWD/judge/testlib"`。

独立评测示例，在解包目录下执行。先完成下一节的评测机运行环境配置。

```sh
printf '#include <stdio.h>\nint main(void){puts("42");}\n' > main.c
printf '0\n' > input.txt
printf '%s\n' '{"mode":"selftest","language":"c","time":1,"memory":128,"source":"main.c","input":"input.txt"}' > request.json
judge/bin/catsilicide request.json result
```

## cafe 首次准备

1. 将 `oj.siornya.cafe` 的 DNS 指向服务器。安装 Nginx、Certbot、curl 和 Ubuntu 运行库（`libsqlite3-0 libyaml-cpp0.8`）。在启用 cgroup v2 的主机安装 IOI isolate 2.7 并启动 `isolate.service`。按项目 README 安装编译工具与 `judge/install-toolchains.sh`，保留系统 GCC 和原有 Node。Web 使用包内 Node。
2. 将下列命令从含 `deploy/` 的项目目录执行，以 `siornya` 为 SSH 部署用户示例。服务账号运行应用，部署账号负责切换版本，数据库保存在独立的 `/var/lib/waaa-oj`。先用 Certbot 为该域名签发证书。Nginx 配置单独保存在 cafe 的 `~/.config/waaa-oj/nginx/`。首次签发使用该目录中的 HTTP 临时配置，取得证书后切换为正式配置。

```sh
getent passwd waaa >/dev/null || sudo useradd --system --user-group --home-dir /var/lib/waaa-oj --shell /usr/sbin/nologin waaa
sudo install -d -m 755 -o siornya -g "$(id -gn siornya)" /var/www/oj /var/www/oj/releases
sudo install -m 644 deploy/waaa-web.service deploy/catsilicide.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable waaa-web.service catsilicide.service

sudo install -d /var/www/letsencrypt
sudo install -m 644 "$HOME/.config/waaa-oj/nginx/oj-http" /etc/nginx/sites-available/oj
sudo ln -sfn /etc/nginx/sites-available/oj /etc/nginx/sites-enabled/oj
sudo nginx -t && sudo systemctl reload nginx
sudo certbot certonly --webroot -w /var/www/letsencrypt -d oj.siornya.cafe
sudo install -m 644 "$HOME/.config/waaa-oj/nginx/oj" /etc/nginx/sites-available/oj
sudo nginx -t && sudo systemctl reload nginx
```

3. 使用 `sudo visudo -f /etc/sudoers.d/waaa-deploy` 授予部署用户重启这两个单元的权限，例如 `siornya ALL=(root) NOPASSWD: /usr/bin/systemctl restart waaa-web.service catsilicide.service`。更新 Nginx 或 unit 模板时由管理员重新安装并校验。
4. 在 GitHub 配置 `SERVER_HOST`、`SERVER_USER`、`SERVER_SSH_KEY`、`SERVER_KNOWN_HOSTS`，非 22 端口额外配置 `SERVER_PORT`。前三项与 cafe 参考工作流同名，值需在 OJ 仓库可用。`SERVER_KNOWN_HOSTS` 填入与连接主机、端口匹配且已核对指纹的 OpenSSH known_hosts 记录。`cafe` 是本机 SSH 别名，runner 需要能直连的主机地址。
5. 标签部署会在 `/var/www/oj/releases/` 解包并校验，切换 `current`，重启服务并检查 Web 和 worker。升级前备份持久目录。健康检查失败时脚本尝试切回上一个程序目录。初次上线后以 waaa 账号初始化管理员。

```sh
sudo -u waaa env OJ_HOME=/var/lib/waaa-oj /var/www/oj/current/oj/bin/node /var/www/oj/current/oj/server/admin.ts admin
```

## 本地验收发布包

在已安装项目工具链、isolate 和语言运行时的 Linux 评测机上构建前端和原生评测器后，使用一个新的输出目录运行以下命令。验收会分别解包启动 OJ 和执行 C 程序，并比对整包与分包的内容。

```sh
packages=$(mktemp -d)
COMPONENTS=true bash deploy/package.sh "$packages"
bash tests/release.sh "$packages"
```
