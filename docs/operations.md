# 运行与恢复

源码部署的默认目录为仓库下的 `instance/`。随仓库提供的 systemd 单元使用 `/var/lib/waaa-oj`，站点监听 `127.0.0.1:18080`，反向代理对外提供 HTTPS。发布包、Nginx 和首次管理员配置见[部署说明](releases.md)。

## 运行参数

| 参数                  | 读取位置                            | 默认值及作用                                                                              |
| --------------------- | ----------------------------------- | ----------------------------------------------------------------------------------------- |
| `OJ_HOME`             | Web、管理员命令、源码 worker 启动器 | `instance/`，相对于进程工作目录；生产建议使用绝对路径。直接运行原生 worker 时由命令行传入 |
| `PORT`                | Web、Vite API 代理                  | `8080`；配套 Web 单元设置为 `18080`                                                       |
| `OJ_JUDGE`            | 源码 worker 启动器、真实评测验收    | 仓库下的 `judge/build/catsilicide`                                                        |
| `OJ_RETENTION_DAYS`   | 原生 worker                         | `30` 天，可设 0–36500；影响原始材料、可重放期限及过期清理                                 |
| `OJ_BOX_QUOTA`        | 原生评测器                          | 缺省由评测环境决定；配置值为 `块数,文件节点数`，需要 box 文件系统支持配额                 |
| `OJ_SELFTEST_METRICS` | Web                                 | 设为 `1` 才向用户展示自测的运行指标                                                       |

## 排查一次提交

1. **网页打不开**。在服务器本机请求 `curl -fsS http://127.0.0.1:18080/api/`，先确认 Web 能返回页面数据，再检查反向代理。源码默认端口改用 8080。
2. **提交一直排队**。检查 Web 和 worker 的数据目录、worker 状态与日志。每个数据目录只运行一个原生 worker。worker 中断后，会重新排队处理被打断的任务；等待恢复时可继续通过 Web 查询原提交编号。
3. **判定为 JE**。记录提交号、评测号、题号和所用版本，检查 isolate 服务、固定编译器路径、可用磁盘空间及 worker 日志。材料保留期间，使用同一工具链和 `artifacts/judgement-*/request.json` 在新的结果目录重放；按目标评测号选择材料。源码、标准答案和执行文件仅供有权维护者在服务器读取。
4. **重评返回材料到期**。原判定和历史编号继续可查；原始材料到期后无法直接重评。检查保留天数以及是否有到期前保存的完整备份。

```sh
systemctl status waaa-web.service catsilicide.service isolate.service
journalctl -u waaa-web.service -u catsilicide.service -n 100 --no-pager
```

## 停服备份与恢复演练

备份窗口内停止 Web 和 worker，两者都停止后打包整个 `OJ_HOME`。目录包含数据库、可能存在的 WAL 文件、隐藏点与答案、评测材料和会话签名密钥。归档应存放在仅管理员可读的位置。

以下为配套 systemd 部署的冷备份示例，备份目录位于持久目录之外。脚本退出时重新启动原服务。

```sh
sudo bash -e <<'SH'
umask 077
install -d -m 700 /var/backups/waaa-oj
staging=$(mktemp /var/backups/waaa-oj/.partial-XXXXXXXX)
archive=/var/backups/waaa-oj/site-${staging##*-}.tar
systemctl stop catsilicide.service waaa-web.service
trap 'systemctl start waaa-web.service catsilicide.service' EXIT
tar -C /var/lib/waaa-oj -cf "$staging" .
tar -tf "$staging" > /dev/null
mv "$staging" "$archive"
echo "$archive"
SH
```

恢复演练使用独立空目录，按归档恢复文件权限，并确保测试 Web 与 worker 都指向恢复副本。先以原账号登录，检查题库和历史榜单，再用已知解提交一次带有落盘测试数据的题。只有新提交得到预期判定，才验证了恢复后的程序能够读取数据库之外的输入和答案。仓库提供一次性临时站点演练，用于复现上述检查。 [恢复验收脚本](../tests/recovery.ts) · [测试命令](testing.md)

在独立 Linux 测试机上，可按以下步骤实际打开备份副本。使用有权读取归档的服务账号，先进入与归档对应版本的整包解压目录，将 `archive` 设为实际备份文件。两个进程应使用同一个恢复目录；选择一个空闲的测试端口。

```sh
archive=/path/to/site-backup.tar
restored=$(mktemp -d)
tar -xf "$archive" -C "$restored"
printf '%s\n' "$restored"
OJ_HOME="$restored" PORT=18081 oj/bin/node oj/server/web.ts
```

保留 Web 终端，在第二个终端回到同一解包目录，用刚才打印的路径运行 `judge/bin/catsilicide worker /实际恢复目录 "$PWD/judge/testlib"`，浏览器访问回环地址的 18081 端口。正式恢复前还应核对归档时间、可执行程序版本和目标服务账号对持久目录的读写权限。
