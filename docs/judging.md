# CatSilicide 评测手册

普通代码题经过编译、运行和答案检查。validator 检查输入，主标程补齐或核对标准输出，checker 按正式配置给出单点判定。在工作台中设置的预期 AC、WA 等是验题的对照结果。缺少边界数据时，错解可能全点 AC；此时应补点再验题。发布使用验题通过时固定的输入和答案。

## 编译环境与语言选择

| 语言   | 单文件出题程序 | 固定环境                    | 选手额外选择                         |
| ------ | -------------- | --------------------------- | ------------------------------------ |
| C      | `.c`           | GCC 13.2.0，GNU C11         | —                                    |
| C++    | `.cpp`         | G++ 13.2.0，GNU C++20       | 同一编译器的 GNU C++14、C++17、C++23 |
| Java   | `.java`        | OpenJDK 21.0.4              | OpenJDK 17.0.17                      |
| Kotlin | `.kt`          | Kotlin/JVM 1.9.24           | —                                    |
| Python | `.py`          | PyPy3 7.3.15，Python 3.9.18 | —                                    |

出题人按语言族选择选手可用语言。选手在提交页选择允许的具体版本。多文件模式将入口源文件与辅助源码作为同一份程序提交，保留文件名；相关限制和语言标识分别见[文件接收](../server/data.ts)及[语言定义](../shared/problem.ts)。

## 判定与反馈

普通 ICPC 题可直接载入以下模板。若比赛允许展示正式提交的运行指标，把该题的 `showPerformance` 改为 `true`，重新验题后将这个正式版本用于比赛。

```yaml
evaluation:
    stop: first-failure
feedback:
    showFailedCase: false
    showPerformance: false
```

题库练习始终展示实际运行过的选手代码的性能摘要。编译失败或只检查答案文件时没有选手运行数据。比赛读取开赛用题锁定版本的策略。OI 和 IOI 模板控制按点或分组计分，校赛榜使用 ICPC 规则。判定速查、自测、交互通信与多轮协议详见[站内评测说明](../src/help/judging.html)；可直接载入的原文在[模板目录](../judge/presets)。

## 独立运行一次评测

Linux 主机准备好 isolate、cgroup v2 和 OJ 固定工具链后，可从仓库根目录执行以下示例。输入文件路径相对于清单所在目录解析，最后一个参数指向尚未创建的结果目录。

```sh
work=$(mktemp -d)
cp example/main.cpp "$work/main.cpp"
printf '7\n' > "$work/input"
printf '%s\n' '{"mode":"selftest","language":"cpp","time":2,"memory":128,"source":"main.cpp","input":"input"}' > "$work/request.json"
judge/build/catsilicide "$work/request.json" "$work/result" > "$work/report.json"
node --input-type=module - "$work" <<'JS'
import { readFileSync } from "node:fs";
import { join } from "node:path";
const dir = process.argv[2];
const report = JSON.parse(readFileSync(join(dir, "report.json"), "utf8"));
if (report.verdict !== "OK") throw Error(JSON.stringify(report));
console.log(readFileSync(join(dir, "result", report.outputFile), "utf8").trim());
JS
```

自测成功的判定为 `OK`，这个示例输出 `49`。正式判题模式 `batch` 还要提供 `checker`、`testlib` 及以点号索引的 `cases`，各点包含 `input` 与 `answer` 文件路径。完整请求示例见[原生集成用例](../judge/test_native.py)。使用评测分包时，可执行文件位于解包目录的 `judge/bin/catsilicide`。

## 复用组件与分发

| 组件        | 上游负责                                                            | 本项目负责                                               | 许可及部署                                                                                                                                           |
| ----------- | ------------------------------------------------------------------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| IOI isolate | 隔离进程、资源限制和运行统计                                        | 组装编译与执行参数、分配 box、管理文件、汇总判定         | GPL-2.0-or-later。评测机单独安装上游 2.7，启动服务并配置 cgroup v2。运行时调用外部程序。[上游许可](https://github.com/ioi/isolate/blob/v2.7/LICENSE) |
| testlib     | checker、validator、生成器和交互器可用的接口，以及内置 checker 源码 | 作者程序、数据生成与回归、checker 调用、评分及信息可见性 | MIT。仓库随附固定版本的头文件、checker 和许可，评测包一同携带。[随附许可](../vendor/testlib/LICENSE)                                                 |
| 语言工具链  | 编译或解释各语言程序                                                | 固定版本、校验下载内容、配置入口并在隔离环境中运行       | 发布包随附安装脚本。GCC、JDK、Kotlin 和 PyPy 分别按上游发行条款提供，实际工具链安装在 Linux 主机。[安装脚本](../judge/install-toolchains.sh)         |

前端依赖和 Node 业务依赖的版本以 [pnpm 锁文件](../pnpm-lock.yaml)为准。界面视觉素材的来源与权属见[站点使用手册](site.md)。
