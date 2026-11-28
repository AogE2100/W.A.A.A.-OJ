# 架构与数据模型

## 设计参考

PC²（Programming Contest Control system）是 W.A.A.A. OJ 的首要参考项目。设计比赛中的提交、评测、重评、裁判复核和榜单流程时，优先对照 PC² 的文档与源码。代码题每次接受 1–10 个源文件，合为一份程序评测。提交答案题参考 [UOJ 的提交答案题](https://uoj.ac/problem/85)，公开输入，选手按点提交 .out 文件或 ZIP，由本题 checker 判定。[PC² 官方文档](https://pc2ccs.github.io/) · [PC² 源码](https://github.com/pc2ccs/pc2v9)

## 进程与职责

业务层采用模块化单体。Vue 从同源 Express 服务取得页面数据，注册、授权、出题、比赛和提交都由这个服务处理。Web 将作业写入 SQLite 后即可响应；CatSilicide worker 取作业、运行隔离进程，再将结果写回同一数据库。源码部署的 Web 和 worker 应指向同一台主机上的同一个 `OJ_HOME`。

```mermaid
flowchart LR
	Browser[浏览器] --> Web[Express]
	Web --> DB[(SQLite)]
	Worker[原生 worker] <--> DB
	Web --> Files[上传与测试数据]
	Worker --> Files
	Worker --> Isolate[isolate 编译与运行]
```

| 入口                                                                                                                                 | 维护内容                                       |
| ------------------------------------------------------------------------------------------------------------------------------------ | ---------------------------------------------- |
| [App.vue](../src/App.vue)、[页面类型](../src/types/page.ts)                                                                          | 按页面名挂载视图，传递数据与 CSRF 令牌         |
| [Web 路由](../server/web.ts)、[页面响应](../server/pages.ts)                                                                         | 会话、权限、题库、工作台、提交和结果投影       |
| [草稿事务](../server/studio.ts)、[草稿编辑](../server/data.ts)、[前端编辑会话](../src/studio-session.ts)                             | 跨分区收集、临时上传、冲突检测与幂等提交       |
| [队伍与题单](../server/teams-lists.ts)、[比赛](../server/contests.ts)、[榜单](../server/standings.ts)、[Rating](../server/rating.ts) | 报名名单、锁题、罚时、封榜、计分结算           |
| [worker](../judge/worker.cpp)、[引擎](../judge/engine.cpp)、[隔离执行](../judge/isolate.cpp)                                         | 领取作业、编译与运行、恢复中断、保留和清理材料 |
| [共享题目类型](../shared/problem.ts)、[评分策略](../judge/scoring.cpp)                                                               | 配置字段、语言标识和 YAML 评分语义             |

## 一次发布如何影响评测

1. 工作台把上传文件和编辑操作收成完整草稿。临时阶段关联题号、用户、基础修订及有效期。提交事务重新核对权限和修订，其他窗口已保存时返回冲突。
2. 整题验题把草稿更新、修订递增、固定任务输入和重试凭据置于同一事务。worker 校验各点、补齐或核对答案、执行参考解，将通过时的快照写入验题任务。
3. 发布事务检查当前修订及其最新验题报告，以该报告的快照建立正式版本，更新题目的发布指针。对同一通过报告重复发布会找到同一个版本。
4. 练习提交绑定当时的正式版本，比赛提交使用创建比赛时锁定的版本。后续发布只影响采用新版本的提交。显式重评会为原提交增加一次评测，沿用原时间和保留的材料。

## 数据保存在哪里

SQLite 采用 WAL 和外键，初始格式为 1。以下是排查时常用的关联，完整字段与约束见[建库脚本](../server/schema.sql)。

| 记录                                                                    | 如何关联                                                            |
| ----------------------------------------------------------------------- | ------------------------------------------------------------------- |
| `users`、`admin_invites`、`settings`                                    | 用户身份、管理员个人码、签名会话所需的站点密钥                      |
| `problems`、`studio_stages`、`studio_commits`                           | 当前草稿与修订、临时草稿、提交重试凭据                              |
| `versions`                                                              | 每个正式快照引用唯一验题报告；`problems.published` 指向当前公开版本 |
| `jobs`、`queue_order`、`judgements`                                     | 提交或试跑等作业、待处理顺序、同一提交历次执行和当前判定            |
| `teams`、`team_members`、`problem_lists`、`list_problems`               | 队伍成员、题单归属和顺序；个人进度从正式提交计算                    |
| `contest_problems`、`contest_entries`、`contest_roster`、`contest_jobs` | 比赛锁定版本、参赛单位、报名时的选手名单、比赛提交                  |
| `registration_status`、`rated_contests`、`rating_changes`               | 待批准及取消报名、计分赛结算和个人变化                              |
| `attachment_blobs`、`point_files`、`judge_materials`                    | 附件正文、测试数据文件引用和有保留期的执行目录                      |

草稿和快照可内嵌小数据，也可引用 `OJ_HOME/points/` 的文件。执行记录和重放材料在 `OJ_HOME/artifacts/`。完整恢复需要数据库和对应文件来自同一次备份。保留期如何影响重评见[运行与恢复](operations.md)。
