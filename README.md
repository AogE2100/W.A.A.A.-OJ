# W.A.A.A. OJ

校内单站点，首批提供 C++17 标准输入输出题。Vue 3 单文件组件提供出题、试评、发布与提交页面。Vite+ 管理安装、开发、检查、测试、构建及项目任务。业务层使用 TypeScript 模块化单体，另起一个 TypeScript worker。两个进程在同一台主机共享 SQLite 数据库。实现顺序见 [PLAN.md](PLAN.md)。

## 启动

需要全局 Vite+ CLI（vp）和可访问 Linux Docker Engine 的 Docker CLI。本次在 Apple Silicon、Node.js 26.13.1 和专用 Colima Linux 虚拟机上验收。容器运行时须支持 cgroups、内存和进程数限制。编译镜像包含 g++、sh 及 GNU coreutils。普通启动过程只监听回环地址。

```sh
vp env install
vp install --frozen-lockfile
vp build
docker pull gcc:14-bookworm
```

已有本次验收用的 Mac 环境时，先在终端执行下面三行即可使用已导入的镜像。第一行指向本次下载的临时工具。如果系统已安装 Colima 和 Docker CLI，可以使用系统版本。新机器可以通过 Homebrew 安装 colima 和 docker，再创建同名 profile。

```sh
export PATH="/private/tmp/waaa-tools/bin:$PATH"
colima start --profile waaa --cpu 2 --memory 3 --disk 12 --vm-type vz --mount none --activate=false --ssh-config=false
export DOCKER_HOST="unix://$HOME/.colima/waaa/docker.sock"
```

首次在仓库根目录创建管理员。以下为 zsh 命令，密码从标准输入读取。将 Web 和 worker 分别运行于两个终端，两个终端都从仓库根目录启动。worker 终端需要上面的 Docker 环境变量。

```sh
read -rs 'OJ_ADMIN_PASSWORD?管理员密码（至少 8 位） '
printf '%s\n' "$OJ_ADMIN_PASSWORD" | vp run admin admin
unset OJ_ADMIN_PASSWORD
vp run start
```

```sh
vp run worker
```

浏览器打开 [本地站点](http://127.0.0.1:8080)。管理员在「管理」创建单次邀请码，用户注册后，管理员可以在同页授予或撤回出题权限。出题人自行在工作台发布。通过 `PORT` 可修改 Web 端口。通过 `OJ_HOME` 可指定两个进程共同使用的数据目录，默认 `instance/`。停止 Web 和 worker 后可用 `colima stop --profile waaa` 关闭验收虚拟机。

## 开发环境与依赖

从仓库根目录运行 `vp env current` 可查看实际环境。Vite+ 根据 `.node-version` 选择 Node.js 26.13.1，根据 `package.json` 选择 pnpm 12.23.0。依赖通过 `vp add`、`vp remove`、`vp update` 维护，复现安装使用 `vp install --frozen-lockfile` 和仓库的 `pnpm-lock.yaml`。

项目工具和任务集中配置在 [vite.config.ts](vite.config.ts)。`vp run` 调用项目内的 `vpx`，由随 Vite+ 安装的 oxc-node 转换 Web、worker 和验收脚本的 TypeScript，开发监听使用 `vpx --watch`。`vp fmt` 使用 Oxfmt，`vp lint` 使用 Oxlint 及 Vue 插件，`vp test` 使用 Vitest，`vp build` 使用 Vite、Rolldown 和 Oxc 压缩 JavaScript。Vue 模板额外经过 vue-tsc 检查。执行 `vp toolchain` 可查看本机加载的版本，执行 `vp run verify` 可一次完成静态检查、Vue 类型检查、单元测试和前端构建。

## 前端开发

在仓库根目录分别执行 `vp run api:dev` 和 `vp dev`，打开开发服务器打印的回环地址（默认 5173），即可热更新 Vue 页面。Vite 将 /api 请求代理给本地 Express（默认 8080），登录和表单使用同源会话。要执行评测，还需启动 `vp run worker`。生产模式执行 `vp build` 后，`vp run start` 从同一 Express 端口提供页面与 API。

项目根目录使用 create-vue 的应用布局。浏览器从 `index.html` 加载 `src/main.ts`。页面放在 `src/views/`，可复用组件放在 `src/components/`，样式放在 `src/assets/`，按原名发布的静态文件放在 `public/`。Express 与评测 worker 位于 `server/`，跨端题目类型位于 `shared/`。

Vue 根组件在 [src/App.vue](src/App.vue)，出题工作台在 [src/views/StudioView.vue](src/views/StudioView.vue)，工具链配置在 [vite.config.ts](vite.config.ts)。安装 vp 的步骤见 [Vite+ 官方指南](https://viteplus.dev/guide/)。

## 页面布局

左侧导航从上至下为主页、比赛、题库、题单、提交。比赛与题单在下一阶段开放。主页使用 `/home`，公共题库沿用 `/`。点击栏底头像可打开账号菜单，管理员可从中进入站点管理。

| 页面             | 内容位置                                                                                                 | 按钮位置                                                                           |
| ---------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 公共题库         | 顶部依次显示页名、筛选区和全宽题表。关键词、标签、个人状态可组合筛选，按题号顺序分页。                   | 搜索和清除筛选放在结果数右侧；有出题权限的用户在页名旁进入工作台或新建题目。       |
| 题目与预览       | 题面按单列阅读，样例输入、输出纵向排列。右栏显示题目编号、提供者、提交统计、标签及本人最近五次正式提交。 | 题首的「提交代码」进入该正式版本的独立提交页，可粘贴源码或选择文件。               |
| 出题工作台       | 顶部显示当前修订与双语预览，左栏目录定位题面、程序、数据和验题，右栏编辑。窄屏目录移到表单上方。         | 保存和上传按钮跟随各自表单。验题与发布位于最后一节，发布按钮绑定同修订的通过报告。 |
| 我的提交与结果   | 历史页按行排列题号、版本、时间及状态。结果页先显示判定，再展示诊断或验题明细。                           | 提交编号进入详情，结果下方返回题目或工作台。                                       |
| 登录、注册与管理 | 账号表单居中单列；管理页分为邀请码、出题授权两个面板。                                                   | 账号确认按钮铺满表单宽度，撤销或撤回紧邻具体对象。                                 |

桌面视觉依据同工作区 LonetrailUI 档案馆的取样色板和同题排版研究。暖象牙白承托正文，炭黑用于导航和栏题。薄荷青、琥珀黄、砖红组成同一条识别带，在首页放大成弧线，在列表标题栏贴齐左缘，从左到右各占 6 px。黑栏高 60 px，距表头 12 px，栏题与首列共用文字起线。信号橙标记主要操作，AC 与 WA 各自保留文字判定和状态色。界面使用 CSS 绘制色带。字体按档案馆的 `font.md` 分工：西文正文首选 Helvetica，中文正文优先思源黑体，中文标题和按钮优先方正雅宋，回退至思源宋体或系统宋体。界面数字优先使用本机的 Novecento Wide，缺字或未安装时随所在文本回退。代码和样例数据使用等宽字体。各字族从本机匹配。五项侧栏图标取自孤星视觉档案馆的 `icons/menu-icons-clean.svg`，通过 SVG 符号 ID 引用，保留原图形和比例。

题库的「我的状态」优先展示本人历次正式提交中的 AC，否则展示最后一次正式提交的判定或队列状态。尚未提交显示短横线。

样例默认逐行编号。在出题工作台的「样例左侧编号」选择「测试组号」后，每行填写一组的输入行数和输出行数。若输入首行是总组数 T，勾选对应选项。中英文题面共享分组，每组只在首行显示组号，复制按钮保留原始样例文本。

## 复现「整数平方」

[example](example) 包含这道题的全部 C++ 源码、单点文件和 ZIP。下表可手动执行，也有自动验收脚本。

| 步骤 | 网页操作                                                                                                                                                                      | 应观察到的结果                                                                                                               |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| 1    | 新建草稿，中文标题填「整数平方」，描述填「给定 0 到 100000 的整数 n，输出 n 的平方」。英文仅填标题 Integer square。公共样例填 2 和 4。保存并切换英文预览。                    | 同一题号显示英文标题和中文描述。                                                                                             |
| 2    | 依次保存 main.cpp、validator.cpp、alternative.cpp、misses-zero.cpp、generator.cpp。用途依次选主标程、输入校验器、AC、WA、生成器；后三个命名为 alternative、misses-zero、gen。 | 草稿包含五份程序。                                                                                                           |
| 3    | 导入 ordinary.zip，其中有 positive.in 和 positive.out。再将 invalid.in 作为单点 invalid 上传。点击验证。                                                                      | validator 对 invalid 报输入非法，报告提供约束诊断。                                                                          |
| 4    | 删除 invalid 再验证。                                                                                                                                                         | positive 的已提供答案得到核对。错解在整题得到 AC，报告显示覆盖不足，禁止发布。                                               |
| 5    | 加入生成点 zero，选 gen，参数填 `["0"]`，种子填 42。再验证。                                                                                                                  | gen 收到两个参数 0 和 42，生成输入 0。主标程补齐答案 0。两份正确解 AC，错解在 zero 得到 WA。通过报告可查看验过的输入与答案。 |
| 6    | 通过工作台发布，以选手账号打开题面，分别提交 main.cpp 和 misses-zero.cpp。                                                                                                    | 选手得到 AC 和 WA，两次提交均显示绑定的正式版本。                                                                            |
| 7    | 修改草稿时限或删除 zero，再尝试用旧报告发布。                                                                                                                                 | 服务端拒绝旧报告；公共题面、正式数据和历史提交保留原版本。                                                                   |

## 验题与版本

- 邀请码在注册事务中消耗。账号角色与出题授权分开存储，每次访问维护页面、预览、报告或数据快照都会检查题目归属与当前授权。
- 保存时检查草稿修订号，过期表单返回 409。验题任务在入队时复制草稿，每次保存均须重新验证。主标程、validator、至少一份 WA 解及至少一个测试点为本阶段的发布条件。
- 单点上传、平铺 ZIP 的同名 .in/.out、带参数和种子的生成点均使用 UTF-8。单文件上限 256 KiB，每题最多 64 点和 16 份程序。生成器应由作者按种子确定性生成；程序接收参数数组，最后一项为种子。
- worker 校验输入后核对或补齐答案，再以选手使用的编译和逐点比较逻辑试跑参考解。比较按空白分词。WA 解须至少有一处答案不符，其余点只允许 AC 或 WA。编译错误、超时、运行错误、输出超限、基础设施错误都会阻止发布。
- 通过的任务保存已生成的数据、答案、程序、题面、限制和编译镜像 ID。发布事务核对题号及修订号并建立只读正式版本。提交表单同时核对读题时的版本，选手任务始终按绑定版本取数据。重跑验题与选手记录使用不同任务类型。
- SQLite 队列持久化排队、运行中、完成状态。worker 独占另一 SQLite 文件的进程锁，启动时重新排队上次中断的任务。评测基础设施出错会留下 SE；保留历史版本用到的本地 GCC 镜像，按镜像 ID 执行。Web 与 worker 都需要访问站点数据库，只有 worker 需要容器引擎权限。

## 复用与部署边界

| 组件                                                                                  | 负责的部分                                                                                | 本项目负责的部分与部署约束                                                                                                                                                       |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Express、Multer、cookie-session（MIT），yauzl（MIT）                                  | HTTP、表单和上传、签名会话、ZIP 流式解压                                                  | 本项目处理权限、CSRF、修订、导入冲突和解压限额。分发依赖时保留各包声明。                                                                                                         |
| Vue 3、Vite+、官方 Vue 插件（MIT）                                                    | 响应式页面、组件编译、前端开发及生产构建                                                  | 开发服务代理同源 /api 请求；正式运行由 Express 提供 dist/assets 和页面入口。                                                                                                     |
| Node.js 的 node:sqlite，SQLite 核心为公有领域                                         | 本机数据库、事务与文件锁                                                                  | 本项目管理表结构、快照和队列。数据库及 WAL 放在本机持久目录。                                                                                                                    |
| Moby / Docker Engine（Apache-2.0），macOS 验收使用 Colima（MIT）与 Lima（Apache-2.0） | Linux 命名空间、cgroups、容器生命周期；Mac 上提供 Linux 虚拟机                            | worker 为每次编译和每次运行创建独立容器。运行时使用非 root UID、默认 seccomp、禁网、只读根目录、零 capability 和有上限的 tmpfs。不向容器挂载数据库、宿主机目录或 Docker socket。 |
| 官方 GCC 镜像                                                                         | C++17 编译器及运行库；GCC 使用 GPL，libstdc++ 适用 GPLv3 及 GCC Runtime Library Exception | 镜像由运行环境单独获取，业务层调用进程接口。镜像中 Debian 软件包各有许可；再分发镜像时须核对各包声明和源码提供义务。                                                             |

运行时单任务单核，最多 32 个进程、48 MiB 临时文件系统。运行时限 1–10 秒，内存 32–512 MiB，标准输出和错误流受宿主捕获上限约束。编译另用 25 秒、768 MiB 配额。每次运行仅传入该程序和当前点输入，答案由 worker 在容器外比较。选手页仅返回判定与本次源码的编译诊断。容器在 Linux 中共享虚拟机或主机内核，维护者应将评测引擎放在专用机器或虚拟机并维护其补丁。

组件资料见 [Docker 资源限制](https://docs.docker.com/engine/containers/resource_constraints/)、[Moby](https://github.com/moby/moby)、[Colima](https://github.com/abiosoft/colima)、[Lima](https://github.com/lima-vm/lima)、[SQLite 许可](https://www.sqlite.org/copyright.html)、[GCC 官方镜像](https://hub.docker.com/_/gcc) 和 [libstdc++ 许可](https://gcc.gnu.org/onlinedocs/libstdc++/manual/license.html)。

## 测试

```sh
vp check
vp run types
vp test run
vp build
vp run acceptance
vp exec playwright install chromium --only-shell
vp run browser
```

- `check` 运行格式、lint 和 TypeScript 检查；另以 vp run types 检查 Vue 模板及组件属性。`test` 用故障注入覆盖预期 WA 的程序出现 CE、SE、RE、TLE、OLE 时的发布门槛。
- `acceptance` 使用临时 SQLite、真实 HTTP 表单、独立 worker 与 Docker。覆盖邀请码消耗/撤销、双语回退、单点与 ZIP、生成补点、报告及数据访问控制、撤回权限、历史隔离、拒发旧报告、发布第二版后同一份代码从 WA 变为 AC、旧版结果保留。
- `browser` 使用独立的临时站点、Chromium 和真实 Docker，点击网页完成两次失败验题、补点、自助发布与选手首次 AC。两项集成测试均需预先准备镜像。本次测试的浏览器缓存在 `/private/tmp/waaa-browser/cache`，本机可设置 `PLAYWRIGHT_BROWSERS_PATH` 复用。
- 示例和验收使用临时账号。正常站点启动后由管理员自行设置密码。测试结束后临时站点关闭并清理数据。

## 后续范围

下一阶段实现有序公共题单及个人 AC 进度，然后实现三人队报名、比赛固定题目版本、ICPC 罚时和榜单。当前完成单机单 worker 的普通题通路。峰值内存与精确 CPU 耗时展示、批量重判、比赛负载压测、断电及备份恢复演练尚待完成。
