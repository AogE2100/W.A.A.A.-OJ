# W.A.A.A. OJ

Vue 3 和 Express 提供出题、发布、提交和结果页面。Linux 上的 C++17 worker 消费 SQLite 队列，使用 IOI isolate 运行编译器、选手程序、出题程序和 checker。

## 项目设计参考

PC²（Programming Contest Control system）是 W.A.A.A. OJ 的首要参考项目。设计比赛中的提交、评测、重评、裁判复核和榜单流程时，优先对照 PC² 的文档与源码。代码题每次接受 1–10 个源文件，合为一份程序评测。提交答案题参考 [UOJ 的提交答案题](https://uoj.ac/problem/85)，公开输入，选手按点提交 .out 文件或 ZIP，由本题 checker 判定。[PC² 官方文档](https://pc2ccs.github.io/) · [PC² 源码](https://github.com/pc2ccs/pc2v9)

发布包、版本标签和服务器首次配置见[发布与部署](docs/releases.md)。

## 启动

以下命令在装有 Vite+ CLI 的 Ubuntu 24.04 Linux 主机上执行。Web 和 worker 共用本地的 `OJ_HOME`（默认 `instance/`）。评测主机需要启用 cgroup v2，安装上游 isolate 2.7 并启动 isolate.service。安装说明见 [IOI isolate](https://github.com/ioi/isolate/tree/v2.7)。

```sh
sudo apt install curl unzip bzip2 build-essential cmake libsqlite3-dev nlohmann-json3-dev libyaml-cpp-dev
sudo bash judge/install-toolchains.sh
cmake -S judge -B judge/build -DCMAKE_BUILD_TYPE=Release
cmake --build judge/build --parallel
vp env install
vp install --frozen-lockfile
vp build
vp run admin admin
```

指定版本只安装在 Linux 评测机。脚本将出题工具链放在 `/usr/local/lib/waaa-author-1`，将选手的额外 JDK 放在 `/usr/local/lib/waaa-jdk-17.0.17`。macOS 上开发网页和业务后端只需项目的 Node/Vite+ 环境；本地测试真实评测时，在专用 Linux 虚拟机执行上述评测机步骤。已有站点若需重放使用系统编译器的历史提交，应保留相应环境。

管理员初始化从标准输入读取密码。分别运行以下两个进程，浏览器打开 [本地站点](http://127.0.0.1:8080)。Web 端口使用 `PORT` 设置。worker 使用 `OJ_JUDGE` 指定其他位置的可执行文件。

```sh
vp run start
```

```sh
vp run worker
```

旧的正式版本保留其已有的镜像与比较规则。已有旧版本提交的部署可同时启动 `vp run worker:legacy`，并保留这些版本对应的 Docker 镜像。题目在工作台重新验题和发布后使用原生评测机。

评测机的 box 文件系统开启磁盘配额后，设置 `OJ_BOX_QUOTA=块数,文件节点数` 可对每个隔离环境限制磁盘占用。该参数直接传给 isolate 的初始化步骤。

## 开发环境与依赖

从仓库根目录运行 `vp env current` 可查看实际环境。Vite+ 根据 `.node-version` 选择 Node.js 26.13.1，根据 `package.json` 选择 pnpm 12.23.0。依赖通过 `vp add`、`vp remove`、`vp update` 维护，复现安装使用 `vp install --frozen-lockfile` 和仓库的 `pnpm-lock.yaml`。

项目工具和任务集中配置在 [vite.config.ts](vite.config.ts)。`vp run` 调用项目内的 `vpx`，由随 Vite+ 安装的 oxc-node 转换 Web、worker 和验收脚本的 TypeScript，开发监听使用 `vpx --watch`。`vp fmt` 使用 Oxfmt，`vp lint` 使用 Oxlint 及 Vue 插件，`vp test` 使用 Vitest，`vp build` 使用 Vite、Rolldown 和 Oxc 压缩 JavaScript。Vue 模板额外经过 vue-tsc 检查。执行 `vp toolchain` 可查看本机加载的版本，执行 `vp run verify` 可一次完成静态检查、Vue 类型检查、单元测试和前端构建。

## 前端开发

在仓库根目录分别执行 `vp run api:dev` 和 `vp dev`，打开开发服务器打印的回环地址（默认 5173），即可热更新 Vue 页面。Vite 将 /api 请求代理给本地 Express（默认 8080），登录和表单使用同源会话。要执行评测，还需启动 `vp run worker`。生产模式执行 `vp build` 后，`vp run start` 从同一 Express 端口提供页面与 API。

项目根目录使用 create-vue 的应用布局。浏览器从 `index.html` 加载 `src/main.ts`。页面放在 `src/views/`，可复用组件放在 `src/components/`，样式放在 `src/assets/`，按原名发布的静态文件放在 `public/`。Express 位于 `server/`，评测 worker 位于 `judge/`，跨端题目类型位于 `shared/`。

Vue 根组件在 [src/App.vue](src/App.vue)，出题工作台在 [src/views/StudioView.vue](src/views/StudioView.vue)，工具链配置在 [vite.config.ts](vite.config.ts)。安装 vp 的步骤见 [Vite+ 官方指南](https://viteplus.dev/guide/)。

## 页面布局

左侧导航包括主页、比赛、题库、题单和提交。主页使用 `/home`，题库沿用 `/`。登录后点击栏底头像进入个人资料，管理员可从资料页进入站点管理。「选项」（`/options`）提供外观和题目标签设置。登录后可更改用户名或退出登录。每位管理员在此查看内部、外部两个固定邀请码，每个码均可供多人注册。原有账号归为内部成员，原邀请码继续用于注册内部成员。外部成员登录后进入比赛，可组队参加对外比赛，也可在题库练习对外开放的题目。管理员创建比赛时选择内部或对外，发布后比赛范围锁定。对外比赛的赛题在赛中统一开放给已报名成员，赛后入库时全部默认对外开放；管理员随后可在题目页逐题调整。游客仅能浏览对外开放的比赛和题目。

比赛（`/contests`）支持个人报名与队长代队报名。登录后从侧栏「帮助」上方的「队伍」可进入「我的队伍」（`/teams`），查看已加入的队伍，下方可接受或拒绝邀请。点击队名可查看成员与队伍 Rating 走势。队长可以在详情页解散队伍，既有比赛名单与成绩保留。每队 1–3 人，同一账号可加入多队。报名锁定全队名单，每人每场只占一个席位。管理员可用公开题或通过验题的新题创建比赛，新题在赛后自动进入题库。ICPC 榜按通过题数、罚时、最后通过时间排序，每次有效错答罚 20 分钟，CE 和评测系统异常免罚，支持赛末封榜。

计分赛由管理员在创建时勾选。个人初始 Rating 为 1500，队伍使用已加入成员的平均值。开赛按报名名单和赛前个人 Rating 计算，个人与队伍在同一榜单按平均对手得分差进行 Elo 结算（K=32）。单位每人平均变化为 Δ。涨分时 75% 平分，25% 按每题最早提交且最终 AC 的队员分配；跌分和零解题单位平分。缺席或只有系统异常的单位不参与，少于两个有效单位或全场零解题跳过。分数保留小数，页面显示整数。按结束时间结算，重评后重新计算受影响的后续场次。

比赛详情的「本场提交」按距开赛的时长显示提交时间，格式为「时:分:秒」。

题单（`/lists`）中，有出题权限的内部账号和管理员可编排公共题单，内部队长可编排队内题单。外部普通账号可组队参赛，其导航栏隐藏题单入口，也无权创建公共或队内题单。

| 页面             | 内容位置                                                                                                 | 按钮位置                                                                           |
| ---------------- | -------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| 题库             | 顶部依次显示页名、筛选区和全宽题表。关键词、标签、个人状态可组合筛选，按题号顺序分页。                   | 搜索和清除筛选放在结果数右侧；新建与维护题目统一从左侧「出题」进入。               |
| 题目与预览       | 题面按单列阅读，样例输入、输出纵向排列。右栏显示题目编号、提供者、提交统计、标签及本人最近五次正式提交。 | 题首的「提交代码」进入该正式版本的独立提交页，可粘贴源码或选择文件。               |
| 出题工作台       | 顶部显示题名、修订及双语预览；横向导航切换概览、题面、评测配置、出题程序、检查器、测试数据和验题与发布。 | 保存和上传按钮跟随各自表单。验题与发布位于最后一节，发布按钮绑定同修订的通过报告。 |
| 我的提交与结果   | 历史页按日期列出题号、时间及状态。结果页先显示判定，再展示诊断或验题明细。                               | 提交编号进入详情，结果下方返回题目或工作台。                                       |
| 登录、注册与管理 | 账号表单居中单列；管理页提供出题授权。                                                                   | 账号确认按钮铺满表单宽度，授权操作紧邻对应用户。                                   |

桌面视觉依据同工作区 LonetrailUI 档案馆的取样色板和同题排版研究。暖象牙白承托正文，炭黑用于导航和栏题。薄荷青、琥珀黄、砖红组成同一条识别带，在首页放大成弧线，在列表标题栏贴齐左缘，从左到右各占 6 px。黑栏高 60 px，距表头 12 px，栏题与首列共用文字起线。信号橙标记主要操作，AC 与 WA 各自保留文字判定和状态色。界面使用 CSS 绘制色带。字体按档案馆的 `font.md` 分工：西文正文首选 Helvetica，中文正文优先思源黑体，中文标题和按钮优先方正雅宋，回退至思源宋体或系统宋体。界面数字优先使用本机的 Novecento Wide，缺字或未安装时随所在文本回退。代码和样例数据使用等宽字体。各字族从本机匹配。五项侧栏图标取自孤星视觉档案馆的 `icons/menu-icons-clean.svg`，通过 SVG 符号 ID 引用，保留原图形和比例。

题库的「我的状态」优先展示本人历次正式提交中的 AC，否则展示最后一次正式提交的判定或队列状态。尚未提交显示短横线。

样例默认逐行编号。在出题工作台的「样例左侧编号」选择「测试组号」后，每行填写一组的输入行数和输出行数。若输入首行是总组数 T，勾选对应选项。中英文题面共享分组，每组只在首行显示组号，复制按钮保留原始样例文本。

## 复现「整数平方」

[example](example) 包含这道题的全部 C++ 源码、单点文件和 ZIP。下表可手动执行，也有自动验收脚本。

| 步骤 | 网页操作                                                                                                                                                                      | 应观察到的结果                                                                                                                |
| ---- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| 1    | 新建草稿，中文标题填「整数平方」，描述填「给定 0 到 100000 的整数 n，输出 n 的平方」。英文仅填标题 Integer square。公共样例填 2 和 4。保存并切换英文预览。                    | 同一题号显示英文标题和中文描述。                                                                                              |
| 2    | 依次保存 main.cpp、validator.cpp、alternative.cpp、misses-zero.cpp、generator.cpp。用途依次选主标程、输入校验器、AC、WA、生成器；后三个命名为 alternative、misses-zero、gen。 | 草稿包含五份程序。                                                                                                            |
| 3    | 导入 ordinary.zip，其中有 1.in 和 1.out。再将 invalid.in 作为单点 3 上传。点击验证。                                                                                          | validator 对 3 号点报输入非法，报告提供约束诊断。                                                                             |
| 4    | 删除 3 号点 再验证。                                                                                                                                                          | 1 号点的已提供答案得到核对。错解在整题得到 AC，报告显示覆盖不足，禁止发布。                                                   |
| 5    | 加入生成点 2，选 gen，参数填 `["0"]`，种子填 42。再验证。                                                                                                                     | gen 收到两个参数 0 和 42，生成输入 0。主标程补齐答案 0。两份正确解 AC，错解在 2 号点得到 WA。通过报告可查看验过的输入与答案。 |
| 6    | 通过工作台发布，以选手账号打开题面，分别提交 main.cpp 和 misses-zero.cpp。                                                                                                    | 两次提交的结果分别为 AC 和 WA。                                                                                               |
| 7    | 修改草稿时限或删除 2 号点，再尝试用旧报告发布。                                                                                                                               | 服务端拒绝旧报告；公共题面、正式数据和历史提交保留原版本。                                                                    |

## 评测系统说明

项目文档放在 `docs/`，其中包括[首条流程实现计划](docs/PLAN.md)。

网页左侧的「帮助」打开 `/help`，默认展示[评测系统说明](src/help/judging.html)。新增站内帮助时，在 `src/help/` 下添加 HTML 片段，以第一个 `h1` 为标题。构建后可通过 `/help?doc=文件名`（不含扩展名）直接访问。文档包含提交与自测、判定速查、验题与发布、评测规则以及重评与复现。多轮校验协议参考 [ICPC Problem Package Format](https://icpc.io/problem-package-format/spec/2025-09.html#multi-pass-validation)，评分模板见 [judge/presets](judge/presets)。

## 测试

```sh
vp check
vp run types
vp test run
vp build
node tests/contests.ts
vp run acceptance
vp exec playwright install chromium --only-shell
vp run browser
```

原生集成测试在已安装 isolate、语言运行时且 isolate.service 运行的 Linux 主机执行。

```sh
python3 judge/test_native.py judge/build/waaa-judge
```

`acceptance` 在临时数据库上通过 HTTP 验证出题、拒发、正式发布、选手提交、自测与重评。`browser` 用 Chromium 走网页表单，两者都需要原生 worker。`verify` 执行格式检查、类型检查、单元测试和前端构建。

内置 checker 及 testlib.h 来自 [testlib 4f3df1d](https://github.com/MikeMirzayanov/testlib/tree/4f3df1d02ff0d5c8c29195b3c7dbec6db45118df)，上游许可随源码保存在 vendor/testlib/LICENSE。
