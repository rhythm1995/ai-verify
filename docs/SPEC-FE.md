# SPEC-FE.md — 内部 AI 代码验证平台（FE / UI 测试）

| 项 | 值 |
|---|---|
| 版本 | v0.2（实现同步）|
| 日期 | 2026-07-06 |
| 状态 | P5/P6 已实现；P7 auto-heal 简化版已实现 |
| 范围 | FE（Web UI 测试，Python + Playwright），**BE 完成后实施** |
| 依赖 | SPEC.md（BE）——FE 与 BE 共用同一个 platform，project 用 `type` 区分；本文只定义 FE 独有部分 |
| 参考 | TestSprite web-portal/core/ui/* + testsprite-verify.skill.md 的 FE plan 规则 |

> 本 spec 不重复 BE 已定的共享基础设施（两层隔离、docker-compose on ECS、5 档兜底框架、failure bundle、CLI/skills、LLM 网关、Team/Project 模型）。只写 **FE 测试与 BE 测试的差异**。
>
> **v0.2 变更**：① 执行用 `playwright.sync_api`（非 async_api），镜像 `mcr.microsoft.com/playwright/python:v1.49.0-noble` + 容器内 `pip install playwright==1.49.*`（版本对齐镜像预装浏览器）；② §5 两段式 codegen 已实现（fePlan→feCodeFromPlan）；③ §10 auto-heal 已实现**简化版**（从 trace 重生成 code + rerun，不再做 live-DOM 重解析漂移修复）。
>
> **v0.3 变更（C 类 FE 项落地）**：① **§4 uiAuthConfig 字段**已加（Project.uiAuthConfig）；② **§6 browserAuth 注入**已实现（executor 注 BROWSER_AUTH_JSON，`fe-runner/aiverify_runtime.py` 注 cookie/localStorage）；③ **§9 失败采集**已实现（aiverify_runtime 失败时写 screenshot/DOM/trace 到 /artifacts → minio，bundle 含 screenshotUrl/domSnapshot/videoUrl）；④ **§10 failureKind 分类**已实现（FE 失败走 `diagnoseFeFailure`，产 ui-drift/product-bug/plan-quality）。codegen-fe 生成的代码强制走 `aiverify_runtime.start/capture_on_failure` 模板以接 auth + 采集。

---

## 1. 目标

测被测服务的 **Web UI**：用 Playwright 开真实浏览器，像真实用户一样点击/填表/导航，对可见状态做断言。让 agent 写完前端代码后，能自动验证 UI 行为对不对，失败时拿到截图/DOM/视频 + 根因，自驱修复。

**与 BE 的关系**：同一平台、同一 project 模型，`Project.type = frontend`（或一个 project 同时含 BE+FE 测试）。FE 是 BE 之后的扩展阶段。

---

## 2. 与 BE 的关键差异（核心）

| 维度 | BE（SPEC.md）| FE（本文）|
|---|---|---|
| 被测对象 | 后端 API 端点 | Web UI 页面/流程 |
| 执行模型 | requests HTTP 调用 | Playwright 真实浏览器驱动 |
| 测试代码 | Python + requests + pytest | Python + Playwright（`playwright.sync_api`，pinned `1.49.*`）|
| test-runner 容器 | `python:slim`（轻，~200MB）| Playwright 官方镜像（重，~1.5GB，自带 Chromium）|
| codegen 输入 | OpenAPI + 路由代码 + diff/NL + probe | **plan（自然语言 steps）**+ 页面 URL + 测试账号 |
| codegen 输出 | requests 调用 + 状态/字段断言 | Playwright 流程 + 可见状态断言 |
| 选择器 | 不适用（URL 稳定）| **运行时对 live DOM 解析**（漂移源）|
| 漂移 | 无 | **有**（UI 变化破坏测试）；MVP **无 auto-heal**，靠 plan 重生成 |
| 编排 | DAG（producer/consumer/teardown）| **无**（每个 FE 测试端到端自包含，不跨测试传值）|
| 鉴权注入 | JWT 进 HTTP header | JWT + **浏览器登录态**（cookie/localStorage 或登录流程）|
| 失败诊断产物 | trace + 请求/响应 | **截图 + DOM 快照(文本化) + 视频** + 根因 |
| 单测试耗时 | 1-5s | 5-30s（浏览器重）|

---

## 3. 架构（FE 独有部分）

```
platform 容器（同 BE）
  └─ 起 test-runner 容器（FE）
       └─ Playwright Python 镜像（mcr.microsoft.com/playwright/python）
            └─ Chromium（--no-sandbox --disable-dev-shm-usage）
            └─ Python 测试代码（playwright.async_api）
                 └─ 打开被测 UI（baseUrl），驱动流程，断言可见状态
                 └─ 采集：每步截图 + DOM 快照 + 会话视频
```

**容器配置（FE 增量，实现于 `fe-runner/Dockerfile`）**：
- 镜像：`mcr.microsoft.com/playwright/python:v1.49.0-noble`（自带 Chromium 浏览器二进制）
- 容器内 `pip install playwright==1.49.*`（版本对齐镜像预装的浏览器，避免 ABI 不匹配）
- `ENV PLAYWRIGHT_BROWSERS_PATH=/ms-playwright`（用镜像预装的浏览器，不重复下载）
- `--shm-size=2g`（Chromium 共享内存，默认 64MB 会崩）
- Chromium 启动参数：`--no-sandbox`（已在 bwrap/容器内隔离）+ `--disable-dev-shm-usage`
- `--cpus 1 --memory 2g`（Chromium 单实例 ~300-500MB，给足）
- 镜像大，**预拉到 ECS 本地**（docker pull 预热），避免每次 run 冷启动拉镜像
- 其余隔离（read-only / egress 白名单 / cap-drop / seccomp）同 BE

---

## 4. 数据模型扩展

`Test` 加 FE 字段（BE 测试这些为空）：

| 字段 | 说明 |
|---|---|
| `type` | `backend` \| `frontend` |
| `plan` | FE only：`{ planSteps: [{type: 'action'\|'assertion', description: string}], testAccount?: string }` |
| `code` | BE 是 requests 代码；FE 是 Playwright 代码（由 plan 生成，或 agent 直接给）|

`Project.authConfig` 复用 BE 的 JWT 注入；FE 额外需要 `uiAuthConfig`（浏览器登录态注入方式，见 §7）。

---

## 5. codegen（plan → Playwright）[已实现：fePlan → feCodeFromPlan]

**两段式**（抄 TestSprite FE，实现于 `packages/codegen/src/agent/codegen-fe.ts`）：

1. **plan 生成**：从 PRD / 页面 URL / agent 意图 → `planSteps[]`（自然语言描述用户行为，**不写选择器**）。
2. **代码生成**：`planSteps[]` → Python + Playwright 代码（运行时对 live DOM 语义解析定位元素）。

**planSteps 规则**（直接采纳 testsprite-verify.skill.md 的 FE 章节，这是 TestSprite 最扎实的提示词工程）：

- **一动词一步**：`and`/`then` 连两动词 → 拆分
- **描述意图，不写选择器**："提交表单"而非"点击蓝色 Submit 按钮"——语义定位抗 copy 变化
- `Navigate to` 只在第一步（或登录页）；后续用点击过渡，直链 URL 会破坏 SPA 路由
- **1-2 个断言放末尾**，断言"内容存在 **且真的工作**"，而非 UI 文案
- **presence ≠ working**：`<img src=404>` 仍过"元素存在"断言——必须断言真的工作
- **layout/视觉特征要写几何**：涉及布局的功能，断言要写"三张卡片横向并排"而非"区域可见"
- **测试数据自包含**：OAuth/SSO/2FA、文件上传下载、iframe/多 tab 不要写进 plan（超出控制）

> plan 是自然语言，可人工编辑；改 plan 后重新生成代码（§6 的 refine 路径）。

---

## 6. 执行 + sandbox [P5]

**执行器扩展**（BE 的 `TestExecutor` 加 FE 分支）：

```ts
// FE run
spec = {
  type: "frontend",
  code: "<Playwright Python 代码>",   // 或 plan + 运行时代码生成
  targetUrl: "https://<被测 UI>",
  browserAuth: {                       // 浏览器登录态注入
    strategy: "jwt-cookie" | "local-storage" | "login-flow",
    token: "<测试 JWT>",
    loginAccount?: { username, password }   // login-flow 时
  },
  timeoutMs: 60000,                    // FE 比 BE 长
  resources: { cpus: 1, memory: "2g", shmSize: "2g" }
}
```

- 容器内 `python test.py` 跑 Playwright，驱动 Chromium
- 浏览器 context 注入登录态（cookie/localStorage）或执行登录流程
- 采集：每步截图、DOM 快照（HTML 文本化）、会话视频、console 日志
- 超时杀进程回收容器（同 BE）

---

## 7. 被测服务接入约定（FE 增量）

除 BE 的 JWT 接入约定外，FE 还需要：

1. **测试账号**：被测服务提供一个低权限测试账号（用户名/密码），用于 `login-flow` 注入；或
2. **JWT 进浏览器**：被测服务支持从 cookie/localStorage 读测试 JWT 建立会话（`jwt-cookie` / `local-storage` 注入），免登录流程。
3. **被测 UI 网络可达**：test-runner 容器能访问被测 UI 的 URL（部署环境层面，同 BE）。

---

## 8. 兜底层（适配 FE）[P5]

复用 BE 的 5 档框架，FE 的 ③ 质量校验加强：

- **退化断言判别更严**：FE 最大质量问题是"Verify element is visible"这类无主体空断言（TestSprite skill 明确点名）。质量校验必须识别并拒绝：
  - 断言无主体（"Verify something is visible"）
  - 只断言存在不断言工作
  - layout 功能缺几何断言
- **action/plan 一致性**：recorded action 数 < plan action 数 → 判可疑（plan 模糊导致步骤被跳过）
- 其余档（AST/冒烟/择优/置信度）同 BE

---

## 9. 失败诊断 bundle（FE 版）[P5]

```jsonc
{
  "snapshotId": "snap_xxx",
  "runId": "run_xxx",
  "testId": "test_xxx",
  "verdict": "failed",
  "failedStep": {
    "stepIndex": 4,
    "action": "click 'Submit'",
    "screenshotUrl": "minio://...",      // 失败时刻截图
    "domSnapshot": "<文本化 DOM>",        // 不需 vision 模型即可读
    "domDescription": "提交按钮 disabled，表单校验未过"
  },
  "neighborSteps": [/* ±1 步截图 */],
  "testSource": "async def test_...(): ...",
  "videoUrl": "minio://...",              // 完整会话视频
  "rootCause": "提交时邮箱字段为空，前端校验禁用了按钮",
  "recommendedFix": "检查表单默认值或测试数据是否填了邮箱",
  "failureKind": "ui-drift" | "product-bug" | "plan-quality",   // 关键分类
  "confidence": "high"
}
```

`failureKind` 的 **ui-drift vs product-bug** 判别是 FE 诊断的核心（见 §10）。

---

## 10. 漂移处理（auto-heal 简化版已实现）[P5]

BE 无漂移；FE 的核心痛点。

1. **诊断分类**（实现于 Diagnose Agent）：LLM 读 trace + 失败步 + 邻居步，判 `failureKind`：
   - `ui-drift`：UI 变了但流程语义在（按钮改名/组件替换/copy 调整）→ 不是 bug
   - `product-bug`：真的坏了（功能缺失/报错/404）→ 真 bug
   - `plan-quality`：plan 太模糊导致测试本身没测对 → 重写 plan
2. **修复路径**：
   - `ui-drift` → 重新生成 plan/code（plan put + 重 run），不计为产品回归
   - `product-bug` → 报告给 agent 修
   - `plan-quality` → refine plan 重生成
3. **auto-heal（已实现简化版）**：`POST /runs/{id}/auto-heal` → heal-fe Agent 读 trace + 旧 code 重生成 FE code（plan 不变，prompt 强调抗漂移）→ rerun。**未实现**的 TestSprite 高阶版：rerun 时对 live DOM 重新解析选择器（live-DOM 重定位）—— P1 用「重生成整段 code」的简化等价路径替代。

> 关键：FE 测试因漂移易碎，durable suite 的 rerun 要容忍 ui-drift 类失败，避免"UI 改个文案就全红"。

---

## 11. 分阶段（实现进度）

| 阶段 | 范围 | 状态 |
|---|---|---|
| **P5 FE 闭环骨架** | Playwright 执行 + 浏览器容器 + 兜底（FE 版）+ 诊断 bundle + 漂移分类 | ✅ 已实现（fe-runner 镜像 + DockerExecutor FE 分支 + 截图/DOM/trace）|
| **P6 FE codegen** | plan 两段式生成（fePlan → feCodeFromPlan），planSteps 规则落地 | ✅ 已实现 |
| **P7 auto-heal** | rerun 时修复 UI 漂移 | ✅ 简化版已实现（heal-fe 重生成 code）；高阶 live-DOM 重定位未做（见 §10）|

---

## 12. 边界（FE 增量）

### Always do
- FE 测试代码同样当不可信代码，Playwright 容器隔离配置同 BE
- 失败 bundle 单 snapshotId，截图/DOM/视频共享
- planSteps 遵守 §5 规则（自然语言、不写选择器、断言真工作）

### Ask first
- 加新的浏览器登录态注入方式
- 放宽 Playwright 容器资源/能力

### Never do
- 不做 Feature Exploration（自主爬站，明确非目标）
- 不做 live-DOM 重定位式 auto-heal（TestSprite 高阶壁垒，P1 用重生成 code 简化替代）
- 不写硬编码选择器进 plan（破坏抗漂移）

---

## 13. 待确认

- [ ] 浏览器登录态注入主选方式（jwt-cookie / local-storage / login-flow）——取决于被测服务支持哪种
- [ ] Playwright 镜像版本锁定与 ECS 预拉策略
- [ ] ui-drift vs product-bug 的 LLM 分类准确率基线（需 P5 跑样本校准）
- [ ] 是否、何时做 auto-heal（P7 可选项）
