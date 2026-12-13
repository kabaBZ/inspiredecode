# AGENTS.md

InspireDecode（灵感解码）：浏览器扩展，从内容平台取证并产出可交给 agent 的复刻蓝图。技术栈 WXT + React + TypeScript，Manifest V3。

## 先读什么

- 命名领域概念、写 UI 文案、定义数据结构时：读 [docs/GLOSSARY.md](docs/GLOSSARY.md)，使用其中的规范词，避开 `_Avoid_` 列出的同义词。
- 实现解码、蓝图 schema、提示词模板、目标模型限制、agent 交接时：读 [docs/reference/replication-method.md](docs/reference/replication-method.md)。
- 改动模块边界、消息契约、文件归属时：读 [docs/architecture.md](docs/architecture.md)。
- 改动架构、存储、权限、provider 边界、平台适配方式前：读 [docs/adr/](docs/adr/)。

## 原则

**KISS**：用满足当前需求的最小方案。优先平台 API；每个依赖必须删掉多于它引入的代码；不写"以后可能用得上"的抽象、配置项或分支。

**YAGNI**：只为当前这一个平台和当前这一个功能写代码。第二次真实出现同样需求时再抽一层，第三次才固化。没有调用方的代码、配置和开关直接不写。

**单一职责**：一个函数、类或模块只做一件事。描述它需要"并且"时，拆开。纯逻辑（解析、映射、渲染）与副作用（浏览器 API、网络、存储）分开，副作用留在边缘。

**高内聚低耦合**：同一概念的代码放在一起；模块之间只通过明确的输入输出通信，不读对方的内部状态。平台差异只出现在适配器里，蓝图 schema、渲染器和提示词不感知具体平台。

**逻辑清晰**：名字用 GLOSSARY 的规范词；函数短到能一屏读完；数据流显式；错误尽早暴露给用户，不写空 catch，不用静默兜底改变语义。注释解释"为什么"和站点特有的坑，"做什么"交给名字。

## 项目约束

- 前端取证 + BYOK：扩展不运营后端、不托管密钥、不代付模型费用。
- 只支持 OpenAI-compatible 端点；接入时用小图探针确认视觉能力。
- 不引入 ffmpeg、本地模型、`chrome.debugger` 或重型依赖。
- 平台差异隔离在适配器；v1 只做小红书图文。
- API Key 只存 `chrome.storage.local`，不进代码、日志或文档。

## 目录

```
AGENTS.md              本文件
README.md              项目门面
docs/                  所有文档
  GLOSSARY.md          领域术语
  adr/                 架构决策
  reference/           复刻方法等参考资料
src/                   扩展源码
assets/                图标等静态资源
tmp/                   中间产物与临时/测试脚本（不入库）
```

## 工作规则

- 文档只放 `docs/`；根目录只保留 `README.md` 与 `AGENTS.md`。
- 中间产物（截图、抽帧、导出样例、构建产物）和一次性测试/调试脚本放 `tmp/`，不提交。
- 出现"难以回退、脱离上下文会费解、有真实取舍"的决定时，在 `docs/adr/` 新增 ADR；否则不写。
- 领域术语变化时，同步更新 `docs/GLOSSARY.md`，并让代码与 UI 跟随。

## 完成前自检

- [ ] 没有为假想需求增加抽象、配置或开关（KISS / YAGNI）。
- [ ] 每个函数/类只有一个职责；需要"并且"描述就拆。
- [ ] 纯逻辑与副作用分离；平台代码只在适配器。
- [ ] 命名与 `docs/GLOSSARY.md` 一致。
- [ ] 错误可见；没有空 catch 或静默改语义的兜底。
- [ ] 文档在 `docs/`，临时产物在 `tmp/`，仓库无密钥。
