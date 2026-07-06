# SPEC.md — 内部 AI 代码验证平台（BE 优先）


| 项   | 值                                                  |
| --- | -------------------------------------------------- |
| 版本  | v0.4（草案，待确认）                                       |
| 日期  | 2026-07-04                                         |
| 状态  | 待用户确认                                              |
| 范围  | BE（API 测试）端到端；FE（UI 测试）后续另立 spec                   |
| 参考  | TestSprite（Docs/ + testsprite-cli/，仅借鉴设计与协议，不复用代码） |


> v0.2 变更：CLI 改名 `ai-verify`；Web 框架改 NestJS；新增 Next.js 前端；数据模型加 Team 层级；codegen 重写为「多信号融合测整个 API」；新增被测服务测试鉴权约定（JWT 注入）；LLM 网关定 OpenAI 兼容 + api key；网络可达性定性为部署环境问题。
>
> v0.3 变更：codegen 端点合并规则定「路由代码为准 + 不一致写报告」；测试 JWT 接入 P1 只做单一最简路径（平台自签 + 被测服务验签，参考 TestSprite auto-auth）；CI 不内置/不强制，手动接入；FE spec 单独输出（SPEC-FE.md）。
>
> v0.4 变更：引入 **LLM Agent 层**（§6.0）替代硬编码工程；authConfig 改「自然语言描述 + Auth Agent 理解」；codegen 端点发现改 Discovery Agent（删多框架路由扫描）；**Agent Runtime 选 [Pi](https://pi.dev/) SDK 嵌入**（不自建 agent loop，extensions 定制工具，models.json 接公司 LLM 网关）。
>
> v0.5 变更（与实现同步）：DB 改 **MySQL 8.0**（原 PostgreSQL）；P1 部署 **本地 docker-compose**（生产专属 ECS，VM 边界）；LLM P1 用 **OpenRouter**（OpenAI 兼容），公司网关后续接；Run 加 **logs 字段**（可观测）；新增 endpoints `GET /runs`（list）、`GET /runs/{id}/logs`、`POST /tests/discover`、`POST /runs/{id}/auto-heal`；wire shape 用 **mapper**（DB `id` → API `projectId/testId/runId`）；guard ① 加 **JSON-ism 检测**；minio 上传 trace（MinioService）；项目结构 platform/ 抬到 repo root；前端 shadcn/ui + RunHistory + live polling + logs 面板。
>
> v0.6 变更（C 类 18 项落地，见 `docs/superpowers/plans/2026-07-06-c-class-enhancements.md`）：guard ② **smoke 真执行**（接 executor 判 collection 错）；guard ④ **select-best**（codegen N 候选 + guard 打分选优）；**Agent 工具集补全**（read_file/grep_code/read_openapi/read_db/run_test/read_artifact + **beforeToolCall 白名单 hook**）；**Discovery 路由代码扫描**（grep_code，route-code-wins）；**Auth Agent**（NL → 注入规则，`POST /projects/{id}/auth/compile`）；executor **sandbox 网络**（aiverify-sandbox bridge，`AIVERIFY_NETWORK`）+ **seccomp profile**；runner 加 **numpy/scipy**；**BE codegen 两段式**（plan→code）+ **步级 failure bundle**（failedStep/neighborSteps）；**teardown 逆序 + finally 保底**；**退出码契约**（CLI exit 0/1/4/5/12 + HTTP 对应）；**onboard skill**。FE 项见 SPEC-FE.md v0.3。

---

## 1. Objective（目标）

### 1.1 一句话目标

公司内部的 **AI 代码验证平台**：coding agent 每写/改一段后端代码，平台自动生成测试 → 隔离执行 → 失败诊断 → 把"哪里坏了、怎么修"打包喂回 agent，让 agent 自驱修复；通过的测试进入 durable 套件，覆盖率随迭代复利增长。提供 HTTP API + CLI + 前端 dashboard 三个完整 surface。

### 1.2 目标用户


| 用户                                     | 怎么用                                              |
| -------------------------------------- | ------------------------------------------------ |
| **coding agent**（Claude Code/Cursor 等） | 通过 CLI + skills 自驱验证循环（主用户）                      |
| **开发者**                                | 前端 dashboard 查看 run/诊断/审测试；手动触发                  |
| **外部调用方**（可选 CI/PR）                    | 手动接入平台 HTTP API 触发验证；**不内置 CI 集成、不做合并门禁、不绑定 CI** |
| **团队管理员**                              | 前端管理 team/project/被测服务接入                         |


### 1.3 核心目标（必须做到）

1. **端到端**：从"测试意图"到"verdict + 诊断包"一条龙，agent 不需要离开循环。
2. **测整个 API**：多信号融合发现全部端点（不只 OpenAPI 描述的），覆盖受保护端点（JWT 注入）。
3. **安全隔离**：AI 生成的 Python 测试代码当不可信代码，sandbox 强隔离。
4. **可信**：5 档兜底，坏测试不进套件、不误导 agent。
5. **可累积**：durable suite + rerun，覆盖率复利。
6. **agent 自驱**：CLI + skills，agent 自己驱动整个循环。
7. **完整平台**：HTTP API + CLI + 前端 dashboard 三 surface 齐全。

### 1.4 非目标（明确不做）

- ❌ FE/UI 测试（Playwright 浏览器测试，后续阶段另立 spec）
- ❌ Feature Exploration（自主爬站）
- ❌ Auto-Heal（UI 漂移恢复，BE 无此问题）
- ❌ 多租户 SaaS 化（内部，不做 billing；但支持多团队）
- ❌ 内置 CI/PR 门禁集成（不绑定 CI；外部方可手动接入 HTTP API 触发）
- ❌ 前端的可视化 step 编辑器（第一版只读展示，不做所见即所得编辑）

### 1.5 分阶段交付（spec 覆盖完整愿景，实施分阶段）


| 阶段                          | 范围                                                                                                                             | 周期     | 验收                              |
| --------------------------- | ------------------------------------------------------------------------------------------------------------------------------ | ------ | ------------------------------- |
| **P1 闭环骨架**                 | 执行 + 5 档兜底 + 失败诊断 + failure bundle + 被测服务 JWT 接入。codegen 用最简方式（agent 手写 Python 或 LLM 单段）。agent 走 HTTP API                      | ~5-6 周 | 一个 AI 写的 BE 测试能跑出 verdict + 诊断包 |
| **P2 codegen + suite**      | 多信号 codegen（OpenAPI + 路由代码 + diff/NL + probe，测整个 API）+ durable suite + rerun + BE DAG 编排                                       | ~4-5 周 | agent 只给意图/OpenAPI，平台生成并测整个 API |
| **P3 CLI + skills + 前端 v1** | `ai-verify` CLI（HTTP 薄壳 + JSON 契约 + 退出码）+ verify/onboard skill + agent install；**Next.js 前端 v1**（team/project/run/bundle 只读展示） | ~4 周   | agent 自驱循环；人能在前端看 run 和诊断       |
| **P4 前端 v2 + 完善**           | 前端补 codegen 视图、suite 管理、team 管理、测试审批                                                                                           | ~3 周   | 前端完整可用                          |


> 下文每个子系统标注所属阶段 [P1]/[P2]/[P3]/[P4]。

---

## 2. 背景与借鉴 TestSprite

TestSprite 是"agentic coding 时代的验证层"，三层 surface（CLI / MCP / Portal）+ 闭源云端引擎。本平台借鉴其**设计与协议**，不复用代码：


| 借鉴点                                     | 来源                                      | 怎么用              |
| --------------------------------------- | --------------------------------------- | ---------------- |
| 验证循环 create→run→failure get→fix→rerun   | TestSprite agent-loop                   | 核心闭环             |
| failure bundle（单 snapshotId 自洽包）        | TestSprite key-terms                    | bundle schema    |
| `--output json` + 退出码契约                 | testsprite-cli                          | CLI 层契约          |
| 5 档兜底思想                                 | TestSprite verification                 | 扩展为 5 档          |
| agent-targets 多 target skill 分发         | testsprite-cli/src/lib/agent-targets.ts | P3 抄机制           |
| BE 测试 = Python requests+pytest，沙箱白名单    | testsprite-verify.skill.md              | 直接采纳             |
| BE 依赖编排（producer/consumer/teardown DAG） | TestSprite dependency-chains            | P2 实现            |
| API Discovery（多信号 + live probe 发现端点）    | TestSprite api-discovery                | codegen 多信号融合    |
| Auto-Auth（token 注入测受保护端点）               | TestSprite auto-auth                    | 改造为被测服务 JWT 接入约定 |


**不复用**：TestSprite 云端引擎（闭源）、Feature Exploration、Auto-Heal、normalized PRD。

---

## 3. 总体架构

### 3.1 两层隔离模型（核心安全设计）

```
部署宿主（P1: 本地 docker-compose；生产: 专属 ECS 节点，VM 硬隔离边界 —— 挡内核逃逸）
  └─ docker-compose 编排
       ├─ platform 进程/容器（可信控制面，TS/Node + NestJS，spawn docker CLI 起/停 test-runner）
       ├─ mysql 容器（元数据 + run 历史 + logs，云盘卷）
       ├─ minio 容器（产物：trace/日志，云盘卷）
       ├─ demo 容器（被测服务，P1 自带 demo-target）
       └─ test-runner 容器 × N（不可信，每测试一个；BE=runner-image / FE=fe-runner）
            └─ Python 测试代码（BE: requests+pytest / FE: Playwright，受限 fs/网络/资源）
frontend（Next.js，独立 pnpm start 或容器，调 platform API）
```

- **外层**：生产专属 ECS 节点 VM 边界（硬件虚拟化）—— AI 代码即使逃逸出容器，也被 VM 挡住。**P1 本地 docker 无 VM 边界**（开发期接受，生产前上专属 ECS）。
- **内层**：每测试一个独立 Docker 容器 —— 测试进程间隔离 + 资源限额 + 只读 fs。**egress 白名单 + seccomp 见 §11 C4/C5（P1 用 --network host，生产前补）**。
- **信任边界红线**：platform 可信（spawn docker 控制起停）；test-runner 不可信（绝不接触 docker socket / 平台凭证）。

### 3.2 数据流（核心闭环）

```
agent ──(1) 提交验证请求──▶ platform API
                              │
              ┌───────────────┴───────────────┐
              ▼                               ▼
       [P2] codegen                    [P1] 兜底层 5 档
       (多信号发现全端点 →             (AST→冒烟→质量→择优→置信度)
        逐端点多 category 生成)
              │                               │
              └───────────────┬───────────────┘
                              ▼
                       执行器：起 test-runner 容器
                              │
                       [P1] 注入测试 JWT（被测服务接入约定）
                              │
                       跑 Python 测试（requests 打真实被测 API）
                              │
                              ▼
                       收集 verdict + trace + 请求响应
                              │
                       [P1] 失败诊断（LLM 读 trace → 根因 + 修复建议）
                              │
                              ▼
                       存 postgres + minio，组装 failure bundle
                              │
                              ▼
              agent ◀──(2) verdict + bundle + dashboardUrl
              人 ◀──(2') 前端 dashboard 查看 [P3]
                              │
              agent 改代码 ───▶ (3) rerun [P2] / 重新验证
```

---

## 4. 核心概念（数据模型）

照 TestSprite 骨架，简化为内部所需：


| 实体                | 说明                              | 关键字段                                                                                                                                                                                       |
| ----------------- | ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Team**          | 团队（多团队隔离）                       | `teamId`, `name`, `members[]`                                                                                                                                                              |
| **Project**       | 被测服务容器，属一个 team                 | `projectId`, `teamId`, `name`, `baseUrl`（被测 API 根）, `authConfig`（见下）, `discoveryConfig`（OpenAPI url / 代码仓库 / probe 开关）                                                                     |
| **Test**          | 一个可执行测试（Python 代码）              | `testId`, `projectId`, `name`, `code`, `codeVersion`(etag), `endpoint`（针对哪个端点）, `category`(functional/auth/error/boundary/security), `produces[]`, `needs[]`, `setup`(setup/test/teardown) |
| **Run**           | 一次执行                            | `runId`, `testId`, `status`(queued/running/passed/failed/blocked/cancelled), `source`(cli/api/ci/manual), `codeVersion`, `snapshotId`                                                      |
| **Step**          | run 内的步骤（BE 是请求级）               | `stepIndex`, `request`, `response`, `status`, `durationMs`                                                                                                                                 |
| **FailureBundle** | 失败时的自洽诊断包                       | 见 §6.3                                                                                                                                                                                     |
| **Snapshot**      | 一次 run 的不可变快照 id，bundle 内所有产物共享 | `snapshotId`                                                                                                                                                                               |


**`authConfig`（被测服务测试鉴权约定）** —— **接入方自然语言描述 + Auth Agent 理解**（不做结构化配置项）：

- `authDescription`（自然语言）：接入方用自己的话描述"平台怎么访问受保护端点"。例：「我们给测试开了专用 JWT，密钥 `ts_test_xxx`，平台用 HS256 自签、claims 里放 `sub=test`，放 `Authorization: Bearer` 头，我们的网关验签放行」。**密钥轮换、claims 细化等接入方自己解决，写进描述告诉平台即可**。
- **Auth Agent**（§6.0）读 `authDescription` → 生成结构化 `injectionRule`（注入点 / header / 取 token 方式）**缓存**到 project。
- 执行层按 `injectionRule` **确定性注入**（每次 run 不再调 agent——理解一次、缓存、确定性执行）。

**关键不变量**（抄 TestSprite）：bundle 内所有产物共享一个 `snapshotId`，平台**拒绝跨 run 拼接**数据。

**wire shape（实现）**：DB 用 Prisma 默认 `id` 主键，API 层 `packages/api/src/mappers.ts` 转 SPEC 字段名（`id`→`projectId`/`testId`/`runId`）。Run 额外有 `logs` 字段（实时执行日志，可观测，见 §6.3）。

---

## 5. 对外接口

### 5.1 HTTP API [P1 主体，P2/P3 扩展]

REST + JSON，OpenAPI 兼容协议风格；所有命令支持 JSON 输出 + 稳定退出码契约。


| 方法   | 路径                                    | 阶段     | 作用                                               |
| ---- | ------------------------------------- | ------ | ------------------------------------------------ |
| POST | `/api/v1/teams` / `GET /teams`        | P3     | team 管理                                          |
| POST | `/api/v1/projects`                    | P1     | 创建项目（name, baseUrl, authConfig, discoveryConfig） |
| GET  | `/api/v1/projects` / `/projects/{id}` | P1     | 列/查                                              |
| POST | `/api/v1/tests`                       | P1     | 创建测试（直接给 Python code）                            |
| POST | `/api/v1/tests/generate`              | **P2** | codegen：给多信号，返回针对全端点生成的 Python 测试                |
| POST | `/api/v1/tests/{id}/runs`             | P1     | 触发执行（幂等键）                                        |
| POST | `/api/v1/runs/batch`                  | **P2** | wave 编排（DAG 排序，producers→consumers→teardown；body: `{projectId}`）|
| POST | `/api/v1/runs/{id}/rerun`             | **P2** | 重放                                               |
| POST | `/api/v1/runs/{id}/auto-heal`         | **实现**| FE 漂移修复（从 trace 重生成 code + rerun）                |
| POST | `/api/v1/tests/discover`              | **实现**| Discovery Agent（intent+OpenAPI+probe → 端点 + notes）|
| GET  | `/api/v1/runs`                        | **实现**| run 历史（`?projectId=&testId=&limit=`）             |
| GET  | `/api/v1/runs/{id}`                   | P1     | 查 run 状态                                          |
| GET  | `/api/v1/runs/{id}/logs`              | **实现**| 实时执行日志（可观测）                                      |
| GET  | `/api/v1/runs/{id}/failure`           | P1     | 取 failure bundle                                 |


**退出码契约**（CLI 用退出码；API 用 HTTP 状态码 200/400/404/500，语义对应）：


| 码   | 含义                                |
| --- | --------------------------------- |
| 0   | 成功/passed                         |
| 1   | 失败/failed/blocked                 |
| 4   | not found                         |
| 5   | 校验错/payload 过大                    |
| 6   | 冲突（etag/幂等）                       |
| 7   | 超时                                |
| 12  | 不可重试错误（LLM 网关重试后不可达 / codegen 失败） |


### 5.2 CLI [P3]

命令名 `**ai-verify`**（npm 包 `@your-org/ai-verify`）。抄 testsprite-cli 形态：子命令 + `--output json` + 全局 flag（`--dry-run`/`--wait`/`--timeout`/`--team`/`--project`）。是 HTTP API 的薄壳。

### 5.3 Skills + agent install [P3]

- `ai-verify-verify.skill.md`：教 agent 验证循环（抄 testsprite-verify.skill.md 改造）。
- `ai-verify-onboard.skill.md`：首次播种。
- `ai-verify agent install <target>`：分发到 agent target（Claude Code 优先，按需加 cursor/codex），抄 agent-targets.ts 的 own-file / managed-section 双模式 + symlink 防护。

### 5.4 前端 dashboard [已实现 v1]

Next.js 15（App Router）+ **shadcn/ui**。`packages/frontend/lib/api.ts` 封装 `apiGet`/`apiPost`，类型对齐 wire shape（`projectId`/`testId`/`runId`）。

- **首页**（`app/page.tsx`）：ProjectList + TestList + RunHistory（拉 `/runs?projectId=`），点 project 切换 test/run 历史。
- **run 详情页**（`app/runs/[id]/page.tsx`）：每 1.5s 轮询 run 状态 + `logs`，LogsCard 带 spinner 实时展示执行过程（passed/failed 都可见），终态展示 verdict/failure bundle。
- **generate 页**：触发 Discovery（`POST /tests/discover`）+ Codegen（写 test）+ run。

> P4 v2（codegen 审阅/suite 管理/审批/team 成员）未做，前端停留在 v1 只读 + 触发。

---

## 6. 核心子系统（分阶段）

### 6.0 LLM Agent 层（平台大脑）[P1 起逐步引入]

平台的智能部分由 **LLM Agent 层**驱动，**替代硬编码工程**（如多框架路由解析器、规则匹配诊断、结构化鉴权配置）。借鉴 TestSprite——其云端引擎本质是 agent loop（Feature Exploration / Auto-Heal / Cause & Fix 都是 agent 行为）。

**平台 = 确定性控制面（TS/Node）+ Agent 层（LLM agent）**。

**底层 Agent Runtime 基于 [Pi](https://pi.dev/)（[earendil-works/pi](https://github.com/earendil-works/pi)）——用 `@earendil-works/pi-agent-core` + `@earendil-works/pi-ai` 两个 npm 包 SDK 嵌入平台后端**（**不引入 `coding-agent` 包** → 天然无 coding tools / self-modify 风险）。已验证（2026/07/04，详见 §11）：
- **License**：MIT，内部商用合规。
- **LLM provider**：`pi-ai` custom provider 配 OpenAI-compatible endpoint + 自定义 base URL → 接公司 LLM 网关；pi-ai 只收录支持 tool calling 的模型，function calling 一等公民。参考 Pi 的 gateway-then-sandbox 模式，API key 不进 test-runner 容器。
- **工具集**：`agent-core` 的 tools 完全自定义（`AgentTool`，TS）—— `read_file` / `grep_code` / `read_openapi` / `http_probe` / `read_db` / `run_test`（调执行器起容器）/ `read_artifact`。
- **禁危险工具**：`beforeToolCall` hook 可 block 任意工具调用（双保险，防 agent 越权）。
- **Agent 角色**（下表）：每个 Agent = 一套 `systemPrompt` + 工具子集 + 模型配置，复用同一 `Agent` 类，**非独立进程**（省资源）。
- **成熟度**：v0.80.2、活跃、文档全、有测试 + containerization 文档。**风险：0.x 允许 breaking → 锁版本 `~0.80.2`，关注 CHANGELOG**。

**Agent 角色**（共用 runtime，不同 prompt + 工具子集）：

| Agent | 职责 | 替代了什么 | 阶段 |
|---|---|---|---|
| **Discovery** | 读被测代码/OpenAPI/diff/probe，发现全端点，输出端点清单 + `discoveryNotes` | 多框架路由解析器 | P2 |
| **Codegen** | 端点 × category → 测试代码（可自迭代：生成→自跑→修正）| 硬编码模板 | P2 |
| **Diagnose** | 读失败 trace + 查相关代码 → 根因 + 修复 + 置信度 + `failureKind` | 规则匹配 | P1 |
| **Auth** | 理解接入方自然语言鉴权描述 → 生成注入规则（结构化缓存）| 结构化 authConfig schema | P1 |
| **Guard** | 退化断言判别、置信度标注 | — | P1 |

**Agent vs 确定性的分界（关键设计原则，不全扔给 agent）**：

| 用 Agent（开放/探索/推理，低频）| 用确定性（高频/明确/要求稳）|
|---|---|
| 端点发现、复杂诊断、鉴权理解、漂移分类 | AST 校验、DAG 拓扑排序、容器起停、资源限额、幂等/etag、状态机 |

**铁律：agent 的输出必须过确定性校验**（防幻觉）。例：Discovery Agent 报"10 个端点"→ probe 校验真实存在；Auth Agent 生成注入规则→ 执行层按规则确定性注入（**不每次 run 都调 agent**，理解一次、缓存、确定性执行）。

### 6.1 执行引擎 + sandbox [P1]

**执行器接口**（抽象层，P1 用 Docker，将来可换）：

```ts
interface TestExecutor {
  run(spec: {
    code: string;            // Python 测试代码
    targetUrl: string;       // 被测 API 根
    authInjection?: {        // 来自 project.authConfig
      token: string;         // 平台签发/获取的测试 JWT
      injectAs: string; headerName: string; tokenPrefix: string;
    };
    timeoutMs: number;
    resources: ResourceLimit;
  }): Promise<RunResult>;
}
```

**P1 实现：Docker 容器执行器**

- platform 容器通过 docker socket 起 test-runner 容器
- test-runner 容器配置：`--read-only` + `--tmpfs /tmp`；`--network <隔离网络>` + egress 白名单（仅被测 API + LLM 网关，拒公网）；`--security-opt no-new-privileges` + seccomp profile；`--cap-drop ALL`；`--cpus --memory --pids-limit`
- 镜像：`python:3.x-slim` + requests + pytest（白名单）
- **JWT 注入**：执行器把测试 JWT 通过环境变量（`TEST_AUTH_TOKEN`）+ 约定注入点交给测试代码；测试代码读取后加到 requests header（生成的测试代码模板自带这段）
- 容器内：`python test.py`，采集 stdout/stderr/exit/请求响应；超时杀进程，回收容器

**Python 沙箱白名单**（抄 TestSprite）：stdlib + requests + pytest + numpy + scipy；禁 import 项目源码、禁第三方包。

### 6.2 兜底层 5 档 [P1 全做]

生成或接收测试代码后，依次过 5 档 pipeline。任一档失败 → 标记 + 不进套件 + 反馈。


| 档          | 做什么                                                                                     | 拦截           |
| ---------- | --------------------------------------------------------------------------------------- | ------------ |
| ① AST 静态校验 | `ast.parse` + import 白名单 + 危险调用黑名单（os.system/subprocess/socket/eval/exec）+ 必须有真实 assert + **JSON-ism 检测**（bare `true`/`false`/`null` → Python NameError）| 语法错、危险代码、空断言、JSON-ism |
| ② 冒烟执行     | sandbox 内 dry-run，能 import/启动不报 setup 错，5-10s 超时                                        | import/运行时爆炸 |
| ③ 质量校验     | assert 非退化（检查 status code + body 字段）；全过/全挂判可疑                                           | 看似对实则没测      |
| ④ 多生成择优    | codegen 时生成 N 候选，过①②③取最优                                                                | 单次生成质量抖动     |
| ⑤ 置信度标注    | 每个失败诊断带置信度（high/medium/low），agent 据此决定是否采信                                              | 误导 agent     |


> ④ 主要服务 P2 codegen；P1 若 agent 手写代码，①②③⑤ 先行。

### 6.3 失败诊断 + failure bundle [P1]

**failure bundle schema**（自洽，单 snapshotId）：

```jsonc
{
  "snapshotId": "snap_xxx",
  "runId": "run_xxx",
  "testId": "test_xxx",
  "verdict": "failed",
  "failedStep": { "request": {...}, "response": {...}, "assertion": "status == 200", "actual": 500 },
  "neighborSteps": [/* ±1 步 */],
  "testSource": "def test_...(): ...",
  "rootCause": "POST /orders 返回 500，traceback 指向 db constraint violation",
  "recommendedFix": "检查 orders 表 user_id 外键约束，producer 未先创建 user",
  "confidence": "high",
  "traceUrl": "minio://..."
}
```

**诊断**：LLM 读 trace + 失败 step + 邻居 step + 测试源码 → 根因 + 修复建议 + 置信度。走 LLM 网关（P1 OpenRouter / 生产公司网关，OpenAI 兼容）。**LLM 网关容错**：重试 3 次仍不可达 → 硬报错（退出码 12），不降级。

**可观测（实现）**：executor 跑测试时 stdout/stderr 实时回调（`onLog`）→ `runs.service` buffer + 1s 节流写 `run.logs` → `GET /runs/{id}/logs`。前端 run 页轮询 logs 实时展示（passed/failed 都可见执行过程）。失败 trace 上传 minio（`MinioService`），bundle 含 `traceUrl`。

### 6.4 codegen（多信号融合，测整个 API）[P2]

**目标：为整个 API（全部端点）生成测试，不只 OpenAPI 描述的部分。**

端点发现由 **Discovery Agent**（§6.0）驱动——用工具 `read_file` / `grep_code` / `read_openapi` / `http_probe` 读代码与探测，**不写多框架路由解析器**。输入信号（取**并集**发现端点）：


| 信号                                      | 作用                  | 缺失时    |
| --------------------------------------- | ------------------- | ------ |
| **OpenAPI/Swagger**                     | 声明式端点 + schema + 参数 | 用其他信号补 |
| **代码理解**（Discovery Agent 读路由代码） | 发现实际注册端点            | —      |
| **agent 意图 / diff**                     | agent 知道刚写/改了什么，重点测 | —      |
| **live probe**（探测 baseUrl 实际响应）         | 兜底发现文档/代码未提端点       | 探测已知路径 |


**两段式**：意图 → plan（结构化测试用例：endpoint × category）→ Python 代码。plan 可人工改。

**输出**：对每个发现的端点，生成多 category 测试（functional / auth / error / boundary / security），过兜底层 ①②③④。

**测试执行永远打真实 API**（requests 到 baseUrl + 注入测试 JWT），不 Mock。

**端点合并规则**（多信号冲突时）：

- 优先级：**路由代码（真实）> OpenAPI（声明）> probe（探测）> diff/NL（意图）**。冲突时以路由代码为准——它是实际注册的端点，最真实。
- **不一致写报告**：OpenAPI 声明但路由代码没有（幽灵端点）、schema 不一致、路由有但 OpenAPI 漏写等，全部记入测试报告的 `discoveryNotes[]`，让用户看到发现过程的不一致。
- 若所有信号都为空 → 报错（退出码 12），不空想生成。

### 6.5 durable suite + BE DAG 编排 [P2]

- **durable suite**：通过的测试进套件，rerun 重放（不重新 codegen，省 LLM 成本）。
- **DAG 编排**：`produces`/`needs`/`setup` 声明依赖；wave 引擎拓扑排序（producers → consumers → teardown）；变量跨 wave 注入；`--skip-dependencies` 单测；循环依赖检测报错。
- **auto-cleanup**：teardown 反序 DELETE，让 run 幂等。

### 6.6 被测服务测试接入约定 [P1 基础，P2 完善]

平台与被测服务之间的契约，被测方须满足：

1. **测试鉴权通道**：被测服务为测试开一个鉴权方式（密钥/claims/轮换**接入方自己解决**），然后用**自然语言**告诉平台怎么访问（写入 `authConfig.authDescription`）。**Auth Agent**（§6.0）理解这段描述 → 生成注入规则 → 执行层确定性注入。平台**不为鉴权做结构化配置或多 strategy 适配**——接入方描述，agent 理解。
2. **网络可达**：test-runner 容器能路由到被测 API（部署环境层面解决——同 VPC/内网/专线等，非平台设计问题）。
3. **OpenAPI（可选但强推荐）**：被测服务提供 Swagger，显著提升 codegen 覆盖率和质量；无则靠其他信号。

> 接入约定文档单独维护（spec 外），spec 定义 `authConfig` + `discoveryConfig` 的 schema 承载它。

### 6.7 前端 dashboard [已实现 v1]

Next.js 15（App Router）+ shadcn/ui + 调 HTTP API。P1 本地 `pnpm start`（端口 3003）独立跑；docker-compose 里独立 frontend 容器（生产）。

- **v1（已实现）**：project/test 导航、run 历史与状态、**实时 logs 面板**（1.5s 轮询，执行过程可观测）、failure bundle 只读展示（rootCause/recommendedFix/confidence/traceUrl）、generate 触发 Discovery+Codegen。
- **v2（未做）**：codegen 结果审阅、suite 管理、测试审批、team 成员管理。

---

## 7. 项目结构（monorepo）

```
ai-verify/                          # repo root（git）
├── docs/
│   ├── SPEC.md                     # 本文件
│   ├── SPEC-FE.md                  # FE spec
│   └── superpowers/plans/          # 实施计划
├── packages/
│   ├── api/                        # NestJS HTTP API + mappers + dag + storage(MinioService)
│   ├── executor/                   # DockerExecutor（spawn docker，onLog 实时日志）
│   ├── guard/                      # 5 档兜底（Python ast_check.py via spawnSync）
│   ├── diagnose/                   # Diagnose Agent（pi-agent-core）
│   ├── codegen/                    # Codegen Agent（BE intent→code / FE plan→code）+ Discovery + heal-fe
│   ├── cli/                        # ai-verify CLI（commander）+ agent install + verify skill
│   ├── frontend/                   # Next.js dashboard（shadcn/ui）
│   └── shared/                     # 类型/契约
├── runner-image/                   # BE test-runner 镜像（python:slim + requests+pytest）
├── fe-runner/                      # FE test-runner 镜像（Playwright + Chromium）
├── demo-target/                    # 被测 demo（Express + JWT）
├── docker-compose.yml              # mysql + minio + demo
└── Docs/  testsprite-cli/          # TestSprite 参考（gitignore，不属本平台）
```

> 跨语言边界：TS 平台 ↔ Python 测试，通过 Docker 容器隔离（容器内跑 Python），不直接互调。
> DAG 编排在 `packages/api/src/runs/dag.ts`（computeWaves + parseCaptured），非独立 orchestrator 包。

---

## 8. 技术栈 & 代码风格

### 8.1 技术栈


| 组件     | 选型                                                                          |
| ------ | --------------------------------------------------------------------------- |
| 平台后端语言 | TypeScript / Node.js 20+                                                    |
| Web 框架 | **NestJS**（模块化、依赖注入、TS 优先）                                                  |
| 前端     | **Next.js**（App Router）                                                     |
| DB     | **MySQL 8.0**（原设计 PostgreSQL，实现改 MySQL）                                  |
| 对象存储   | MinIO（S3 兼容；MinioService 上传 trace）                                        |
| 执行隔离   | Docker（每测试一容器）+ read-only + cap-drop（BE）；FE 跳过 cap-drop（Chromium 需要）|
| 测试代码   | Python 3.x + requests + pytest（BE）/ + Playwright sync_api（FE）              |
| LLM    | **P1 OpenRouter**（OpenAI 兼容 `/v1/chat/completions`，api key）；**生产公司内部网关**（同协议，无缝切换）；重试 3 次不可达硬报错 |
| 部署     | **P1 本地 docker-compose**；**生产 docker-compose on 专属 ECS**（VM 边界）            |
| CLI    | TypeScript + commander（ai-verify）                                            |


### 8.2 代码风格（抄 testsprite-cli 的工程范式）

- **资源导向 API**：动词（list/get/create）操作资源（team/project/test/run）
- **可脚本化**：所有命令 `--output json`，stdout 只输出可解析数据，人类 chatter 进 stderr
- **幂等**：写操作带 idempotency-key，24h 内重放返回原结果
- **乐观并发**：测试代码用 `codeVersion` etag 防静默覆盖
- **退出码契约**：跨版本稳定，破坏算 breaking change
- **NestJS 规范**：模块/控制器/服务分层；DTO 校验（class-validator）；strict TS；ESLint + Prettier

---

## 9. 测试策略（平台自身）


| 层       | 策略                                                      |
| ------- | ------------------------------------------------------- |
| 单元      | packages 各自单测，Vitest；重点：兜底层规则、DAG 排序、契约序列化、codegen 端点发现 |
| 契约      | API 端到端契约测试，固定输入→固定 JSON/退出码                            |
| 安全      | 恶意测试样本回归集（逃逸/越权/外连/资源耗尽/JWT 伪造），确保 sandbox 拦得住          |
| 集成      | docker-compose 起全栈，跑一个真实 Python 测试通过闭环（含 JWT 注入）        |
| dry-run | 抄 TestSprite，CLI/API 支持 `--dry-run` 用 canned 数据，零依赖验证   |


---

## 10. 边界（always / ask first / never）

### Always do（始终遵守）

- AI 测试代码当**不可信代码**，必须在隔离容器执行，绝不裸 subprocess
- failure bundle 内所有产物共享 `snapshotId`，拒绝跨 run 拼接
- 写操作带幂等键；测试代码改动带 etag
- 所有命令支持 `--output json` + 稳定退出码
- codegen/诊断走公司内部 LLM 网关，数据不出公司
- 测整个 API：端点清单取多信号并集，不限于 OpenAPI
- 受保护端点通过测试 JWT 接入，测真实鉴权后的行为

### Ask first（先问再做）

- 改退出码契约 / JSON schema（breaking change，要评审）
- 放宽 sandbox 隔离（如给测试容器加 capability）
- 改 Python 沙箱白名单（加包/去包）
- 改测试 JWT 签发/验签方式（影响被测服务接入）

### Never do（绝不做）

- 不在 platform 容器外（无 VM 边界处）跑 AI 测试代码
- 不让 test-runner 容器接触 docker socket / 平台凭证
- 不跨 run 拼接 failure bundle 数据
- 不做 FE/UI 测试（本 spec 范围外）
- 不做 Feature Exploration / Auto-Heal（明确非目标）
- 不把测试代码或被测数据发往公司外部 LLM
- 不在 codegen 中 Mock 被测 API（必须打真实端点）

---

## 11. 待确认 / 后续 spec

- [x] ~~被测目标网络可达性~~ → 定性为部署环境问题（§6.6），非平台设计
- [x] ~~LLM 网关协议/鉴权~~ → OpenAI 兼容 + api key（§8.1）
- [x] ~~认证/权限模型~~ → 多团队多项目（§4 Team）
- [x] ~~codegen 端点去重/合并~~ → 路由代码为准，不一致写 `discoveryNotes`（§6.4，Discovery Agent）
- [x] ~~测试 JWT 协议~~ → 接入方自然语言描述 + Auth Agent 理解（§4/§6.0/§6.6）；密钥/claims 接入方自解
- [x] ~~CI/PR 集成~~ → 不内置、不强制，外部方可手动接入 HTTP API（§1.2/§1.4）
- [x] ~~FE spec~~ → 单独输出 **SPEC-FE.md**
- [x] ~~codegen 多框架路由扫描~~ → 删，由 Discovery Agent（§6.0）读代码替代
- [x] ~~Agent Runtime 实现~~ → 选 Pi `@earendil-works/pi-agent-core` + `pi-ai` SDK 嵌入。**已验证（2026/07/04）**：MIT license ✅；custom provider 支持 OpenAI-compatible + 自定义 base URL + tool calling ✅；用 agent-core 不含 coding tools/self-modify ✅；v0.80.2 活跃但 0.x → 锁 `~0.80.2`。**剩**：公司网关 function-calling 兼容需真实 key 实测（P1 第一个任务）
- [ ] 各 Agent 的 prompt 模板与工具子集（P1 先 Diagnose/Auth/Guard，P2 做 Discovery/Codegen）