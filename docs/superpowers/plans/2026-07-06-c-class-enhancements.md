# C 类 18 项增强 — 设计方案与实现计划

> **状态**：✅ 全部 18 项已实现（2026-07-06）。全仓 `pnpm -r build` 绿；guard 19 测试 / api 9 测试通过。DB 字段（uiAuthConfig/codePath/plan）需 `pnpm --filter @ai-verify/api prisma:push` 应用。fe-runner 镜像需 `docker build` 重建（含 aiverify_runtime.py + numpy/scipy）。
> **审计证据**：见各项「证据」行（file:line）。

**Goal:** 把 SPEC 里标注「P1 stub / post-P1 / tightened later」的 18 项全部落地，让平台从「能跑通 happy path」升级到「guard 真拦截、agent 真能读代码、executor 真隔离、FE 真能采证、bundle 真能步级定位」。

**原则**：每批改完先 `pnpm -r build` + 针对性验证再进下一批；不破坏现有 happy path（demo BE 全绿、FE 可生成可跑）。

---

## 批次 G1 — Guard 核心补全（C1, C2）

### C1 guard ② smoke execution
- **现状**：`packages/guard/src/smoke/smoke-runner.ts:11` `smokeRun` 是 stub，直接 `return {ok:true}`。
- **设计**：smoke = 用 executor 真跑一次测试，**只判 collection 级失败**（import/语法/JSON-ism 漏网、collect 阶段崩溃）。assertion pass/fail 都算 smoke 通过（smoke 不判业务对错，只判「能不能跑起来」）。guard.pipeline 调用 `executor.execute({spec, smoke:true})`，executor 在 smoke 模式下把 pytest 的 `--collect-only` 或首跑的 collect 错误转为 smoke-fail。
- **文件**：
  - 改 `packages/guard/src/smoke/smoke-runner.ts`：注入 executor，真跑 + 解析 collect 错误。
  - 改 `packages/guard/src/pipeline.ts`：stage② 调真 smoke。
  - 改 `packages/executor/src/docker-executor.ts`：支持 `smoke` 标志（pytest `--collect-only -q` 快速判 collect）。
- **验证**：构造一份 import 故意写错的测试 → guard smoke 档拦下；正常测试 smoke 过。

### C2 guard ④ select-best（多候选择优）
- **现状**：`codegen.ts:28` 一次 LLM 出 1 个；`guard.pipeline.ts:20` 注释承认 ④ 未做。
- **设计**：codegen 生成 N=3 候选（temperature 抬高 + 3 次）→ guard 对每个跑 smoke + 质量打分（断言密度/无退化断言/JSON-ism）→ 选「smoke 过 且 分最高」者；全不过则取分最高标低置信。落在 codegen 而非 guard（候选生成是 codegen 职责，guard 只打分）。
- **文件**：
  - 改 `packages/codegen/src/agent/codegen.ts`：加 `generateCandidates(n)` 循环。
  - 新增 `packages/codegen/src/select-best.ts`：打分函数（smoke 结果 + AST 质量分）。
  - `runs.service` codegen 调用处改走 select-best。
- **验证**：mock LLM 返回 3 候选（1 个 import 坏、2 个正常）→ 选出正常的；全坏时取分最高 + 低置信。

---

## 批次 G2 — Agent 工具集 + 安全（C10, C11, C9, C3）

### C10 Agent 工具集（补全 6 个）
- **现状**：仅 `http_probe`(discovery)、`read_trace`/`read_test_source`(diagnose)，codegen `tools:[]`。缺 `read_file/grep_code/read_openapi/read_db/run_test/read_artifact`。
- **设计**：新增 `packages/codegen/src/agent/tools/` 共享工具模块，每个工具 = `{name, description, schema, execute(ctx,args)}`：
  - `read_file({path})`：读被测项目代码（限 `projectRoot` 下，防穿越）。
  - `grep_code({pattern, glob})`：ripgrep 子进程扫被测代码。
  - `read_openapi({projectId})`：读 Project.discoveryConfig/OpenAPI 文本。
  - `read_db({table, filter, limit})`：Prisma 只读查询（限表白名单 + limit）。
  - `run_test({spec})`：调 executor 跑一次（供 codegen 自迭代）。
  - `read_artifact({snapshotId, name})`：读 minio 产物。
- **文件**：新增 `packages/codegen/src/agent/tools/{read-file,grep-code,read-openapi,read-db,run-test,read-artifact}.ts` + `index.ts` 聚合。
- **验证**：单元测每个工具的 happy + 边界（path 穿越、limit 越界）。

### C11 beforeToolCall hook（危险工具拦截）
- **现状**：0 hook。
- **设计**：agent 实例化统一走一个 `createAgent` 工厂，注入 `beforeToolCall`：校验工具名在白名单 + 参数合规（read_file 的 path 在 projectRoot 内、read_db 的 table 在白名单、run_test 的 image 在白名单）。违规抛 `BlockedToolError` → agent 收到错误信息自行调整。
- **文件**：新增 `packages/codegen/src/agent/create-agent.ts`（工厂 + hook）；改 5 处 agent 实例化改走工厂。
- **验证**：read_file(`../../etc/passwd`) 被 block；正常路径过。

### C9 Discovery 路由代码扫描
- **现状**：`discovery.ts:31` 仅 `http_probe` + OpenAPI 文本。
- **设计**：Discovery agent 配 `read_file`+`grep_code`+`http_probe`；systemPrompt 教它「route-code-wins：先 grep 被测代码路由定义（Express app.get/NestJS @Controller/Flask @app.route），与 OpenAPI 交叉，再 probe 确认存活」。Project 加可选 `codePath`（被测代码挂载路径）。
- **文件**：改 `discovery.ts`（工具集 + prompt）；schema Project 加 `codePath String?`；executor 把 codePath 只读挂载进 agent 上下文（agent 工具读宿主路径，非容器）。
- **验证**：给 demo-target 代码路径 → Discovery grep 出路由 + OpenAPI 交叉，输出端点清单含路由源码证据。

### C3 Auth Agent（NL → 注入规则）
- **现状**：codegen 仅收 `authContext?: string`，`resolveAuth` 硬编码 self-sign。
- **设计**：新增 `packages/codegen/src/agent/auth.ts`：input = 接入方自然语言鉴权描述（"JWT 放 Authorization Bearer，登录 /login 拿 token，有效期 1h"）→ output 结构化 `AuthRule{strategy, tokenEndpoint?, fields?, header:{name,prefix}, refresh?}`。Project.authConfig 存这个结构化规则；`resolveAuth` 按规则执行（P1 实现 bearer/header 两种）。
- **文件**：新增 `auth.ts`；改 `runs.service.resolveAuth` 按规则解析；新增 API `POST /projects/{id}/auth/compile` 触发编译。
- **验证**：给 demo 的 NL 描述 → 产出 `{strategy:'login-flow', tokenEndpoint:'/auth/login', header:{name:'Authorization',prefix:'Bearer'}}`。

---

## 批次 G3 — Executor 安全加固（C6, C4, C5）

### C6 runner numpy/scipy
- **现状**：`runner-image/Dockerfile:6` 仅 `requests pytest`。
- **设计**：加 `numpy scipy`（走清华镜像，与现有 pip 一致 `--proxy "" -i https://pypi.tuna.tsinghua.edu.cn/simple`）。
- **文件**：改 `runner-image/Dockerfile`。
- **验证**：`docker build` + 容器内 `python -c "import numpy,scipy"`。

### C4 隔离网络 + egress 白名单
- **现状**：`docker-executor.ts:32` 默认 `--network host`。
- **设计**：docker-compose 定义内部 bridge 网络 `aiverify-sandbox`（仅连 `demo-target` + `minio`，无外网）；executor 默认把 runner 加入此网络（`--network aiverify-sandbox`）。egress 白名单 = 网络拓扑本身（sandbox 网络只挂被测服务，天然无外网）。LLM 网关调用在 platform 容器（不在 sandbox），API key 不进 runner。
- **文件**：改 `docker-compose.yml`（加 sandbox 网络 + 把 demo/minio 挂上）；改 `docker-executor.ts` 默认 network 改 `aiverify-sandbox`；`opts.network` 保留覆盖能力。
- **验证**：runner 容器内 `curl 8.8.8.8` 失败、`curl demo-target:3000` 成功。

### C5 seccomp profile
- **现状**：仅 `no-new-privileges`，无 seccomp。
- **设计**：新增 `packages/executor/seccomp/aiverify-default.json`：defaultAction SCMP_ACT_ERRNO，白名单 syscall（clone/execve/open/read/write/socket 受限/network 受限等按 pytest+playwright 最小集）；executor 加 `--security-opt seccomp=<profile>`。FE 镜像需更宽（playwright 要 clone3），用单独 profile。
- **文件**：新增 `seccomp/aiverify-be.json` + `seccomp/aiverify-fe.json`；改 `docker-executor.ts` 按 type 选 profile 挂载。
- **验证**：BE runner 跑通 pytest（不被 seccomp 误杀）+ `keyctl`/`mount` 等危险 syscall 被拒。

---

## 批次 G4 — Bundle 步级 + codegen 两段（C8, C7）

### C8 codegen BE 两段式（intent→plan→code）
- **现状**：`codegen.ts:28` 单段。
- **设计**：仿 FE 的 fePlan/feCodeFromPlan。BE：`bePlan(intent)→{steps:[{request,expect}]}` → `beCodeFromPlan(plan)→requests 代码`。plan 可人工编辑、可缓存。
- **文件**：改 `codegen.ts` 拆 `bePlan`+`beCodeFromPlan`；Test 表加可选 `plan Json?`（BE 也存）。
- **验证**：codegen demo 端点 → plan 含 steps → code 含对应 requests + assert。

### C7 bundle failedStep/neighborSteps（BE 步级）
- **现状**：`getFailure` 整段级，无步级。
- **设计**：执行时让 pytest 输出结构化（`--junitxml` 或自定义 reporter），解析出 step 列表 + 失败 stepIndex；diagnose 读 step 列表，bundle 加 `failedStep:{stepIndex,action,request,response}` + `neighborSteps:[±1]`。
- **文件**：改 `docker-executor.ts`（加 `--junitxml` 产出 + 回传）；新增 `packages/api/src/runs/parse-steps.ts`；改 `getFailure` + diagnose prompt 喂步级。
- **验证**：多 step 测试中间步失败 → bundle.failedStep.stepIndex 指向失败步 + neighborSteps 有 ±1。

---

## 批次 G5 — 编排 + CLI（C13, C18, C12）

### C13 auto-cleanup（teardown 逆序 + 平台兜底 DELETE）
- **现状**：`dag.ts` teardown 顺序 push 末波，无平台级清理。
- **设计**：① teardown wave 内**逆序**执行（后创建的先删）；② 即使中间 wave 失败，teardown wave 仍 best-effort 跑（try/finally）；③ 平台兜底：记录 producer 测试创建的资源 ID（测试通过 artifact 上报），teardown 失败时平台按记录 DELETE。
- **文件**：改 `dag.ts`（teardown reverse）；改 `runs.service.runAll`（try/finally 保 teardown）；新增 `packages/api/src/runs/cleanup.ts`（兜底 DELETE 记录）。
- **验证**：2 个 producer（创资源）+ 2 个 teardown → teardown 逆序跑；producer 失败时 teardown 仍跑。

### C18 退出码契约（CLI + API HTTP）
- **现状**：CLI 仅 exit 0/1/5；controller 无 @HttpCode。
- **设计**：CLI 退出码：0=pass, 1=fail, 2=blocked(guard 拦), 3=not-found, 12=llm-unreachable, 4=其他错。API HTTP 对应：200/422(fail)/403(blocked)/404/503(llm)/500。controller 加 `@HttpCode` + 抛带 code 的异常。
- **文件**：新增 `packages/shared/src/exit-codes.ts`（映射表）；改 `cli/src/index.ts`（按 verdict 映射 exit）；改 `runs.controller.ts`（@HttpCode）。
- **验证**：CLI 跑 fail → exit 1；blocked → exit 2；API POST run guard 拦 → HTTP 403。

### C12 onboard skill
- **现状**：CLI 仅装 verify skill。
- **设计**：新增 `ai-verify-onboard` skill：first-run 引导（建 team/project、配 auth、指向 demo、跑首个验证）。`agent install` 同时装 verify + onboard。
- **文件**：新增 `packages/cli/src/skills/onboard-skill.ts`；改 `install` 命令装两个。
- **验证**：`ai-verify agent install` 后 ~/.claude/skills 出现 onboard + verify。

---

## 批次 G6 — FE 采集 + 鉴权 + 漂移分类（C15, C16, C14, C17）

### C15 uiAuthConfig 字段
- **现状**：0 命中。
- **设计**：Project 加 `uiAuthConfig Json?`（结构：`{strategy:'jwt-cookie'|'local-storage'|'login-flow', token?, cookieName?, loginAccount?}`）。
- **文件**：改 `schema.prisma` + migration；mappers 透出。
- **验证**：Prisma migrate + API 读写 uiAuthConfig。

### C16 browserAuth 注入
- **现状**：executor 只注 HTTP header env，无 cookie/localStorage。
- **设计**：executor FE 分支读 uiAuthConfig → 生成 Playwright 启动脚本片段（`context.add_cookies` / `page.evaluate(localStorage.setItem)` / 跑 login-flow）注入容器 env `BROWSER_AUTH_JSON`；FE 测试模板在 browser 启动后先消费它。
- **文件**：改 `docker-executor.ts`（FE 分支注 BROWSER_AUTH_JSON）；改 fe-runner 测试模板/bootstrap。
- **验证**：uiAuthConfig=jwt-cookie → 容器内 Playwright 带 cookie 访问受保护页。

### C14 FE 截图/DOM/视频采集
- **现状**：0 采集。
- **设计**：fe-runner 测试模板开 Playwright `trace:'on'` + 失败 `page.screenshot()` + `page.content()` 存 DOM；conftest 钩子把 artifacts 写 `/artifacts/`；executor 把 `/artifacts/` 挂回 + 上传 minio；bundle FE 加 `screenshotUrl/domSnapshot/videoUrl/traceUrl`。
- **文件**：新增 `fe-runner/conftest.py`（采集钩子）；改 `docker-executor.ts`（挂 artifacts 卷 + 上传）；改 `getFailure`（FE 分支填 FE 字段）。
- **验证**：FE 测试失败 → bundle 含 screenshotUrl + domSnapshot（非空文本）。

### C17 failureKind ui-drift 分类
- **现状**：类型有 ui-drift/plan-quality，但 diagnose prompt 只产 assertion/timeout/exception/product-bug，FE 走 BE diagnose。
- **设计**：FE 失败走专用 `diagnose-fe` agent（读截图描述+DOM+plan），prompt 教它判 ui-drift（UI 变了语义在）/product-bug（真坏）/plan-quality（plan 模糊）；产出对应 failureKind。
- **文件**：新增 `packages/codegen/src/agent/diagnose-fe.ts`；改 `runs.service` 按 test.type 选 diagnose agent。
- **验证**：FE 失败 bundle.failureKind ∈ {ui-drift,product-bug,plan-quality}。

---

## 实施顺序与验证点

| 批次 | 项 | 难度 | 批末验证 |
|---|---|---|---|
| G3 部分 | C6 | 易 | runner 镜像 build + import numpy/scipy |
| G1 | C1, C2 | 中 | guard 真 smoke + select-best 单测 |
| G2 | C10, C11, C9, C3 | 中重 | 工具单测 + Discovery 路由扫描 e2e |
| G3 余 | C4, C5 | 中 | sandbox 网络 + seccomp profile |
| G4 | C8, C7 | 中 | BE 两段 + 步级 bundle |
| G5 | C13, C18, C12 | 中 | teardown 逆序 + exit code + onboard skill |
| G6 | C15, C16, C14, C17 | 重 | FE 采集 + browserAuth + ui-drift 分类 |

每批结束：`pnpm -r build` 全绿 + 该批针对性验证通过，再进下一批。
