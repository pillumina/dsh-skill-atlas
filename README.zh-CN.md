# Skill Atlas

![Skill Atlas：给 DSH 的 / 菜单加一层技能类别](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/social-preview.zh.png)

[![npm downloads](https://img.shields.io/npm/dm/dsh-skill-atlas?logo=npm&logoColor=red&label=downloads)](https://www.npmjs.com/package/dsh-skill-atlas)
[![DSH](https://img.shields.io/badge/DSH-0.2.2--rc.5%2B-4D6BFE)](https://www.npmjs.com/package/@deepseek-ai/dsh)
[![npm](https://img.shields.io/npm/v/dsh-skill-atlas?logo=npm&logoColor=red&label=npm)](https://www.npmjs.com/package/dsh-skill-atlas)
[![license](https://img.shields.io/badge/license-MIT-green)](./LICENSE)

[English](./README.md) · [简体中文](./README.zh-CN.md)

给 DSH 的 `/` 菜单增加一层**技能类别**：按类别查找技能，无需记住名称。

![`/` 菜单顶部的技能类别](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/atlas-loop.zh.webp)

装上之后类别会自己填满：新装的 skill 由模型归位并生成别名，不需要你动手。原来按名称排列的技能列表保持不变。

## 语言

界面跟随 DeepSeek Harness 的语言设置，中文和英文都已内置：类别标签、面板文案、设置项、`/` 菜单的行内容都在渲染时翻译；模型生成的别名和新类别提案也会使用当前语言。已有的中文别名在英文界面下仍可被搜索命中，只是不显示。

## 它做什么

- `/` 菜单最上面多一组「技能类别」：设计 / 写作 / 工程 / 交付 / 调研 / 整理 / 方法
- 选中类别（或直接输入 `/设计`、`/小红书`）→ 菜单内直接列出该类的 skill，再选中即填入 `/名字 `；点行尾的 `›`（或对它按 <kbd>Tab</kbd>）会展开该类别，顶部一行可点回上层
- **原来那串按名字排的全量列表不动**：分类只是快捷层，猜错也不丢东西
- 新装的 skill 自动落进「未分类 N」，敲 `/skill-sync` 让 agent 归类
- `/` 顶部先给「常用」：收藏 + 最近用过的 5 个，排在类别前面
- 零命中时按意图猜一个候选（「可能是在找…」）：等待模型时菜单里先显示「正在按意图查找…」，结果到了替换这一行，菜单不会空着；输入停止 0.45 秒后才发起查询，两次调用至少隔 3 秒，结果缓存 24 小时；拼音输入法组合期间完全不查、不记，提交后再重新匹配

展开某个类别后，菜单内直接列出该类别的技能，顶部一行显示当前位置并可点回上层；
选中任一行后填入 `/技能名 `。

![`/` 菜单内展开的单个类别](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/menu-drill.zh.png)

语义兜底：查询与所有技能名、别名均不匹配时，由模型给出候选。下例中「做个竞品对比表」
不匹配任何名称，但「对比」出现在 `vendor-scan` 的说明里，模型据此返回该技能。

![`/` 菜单里的语义兜底](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/menu-semantic.zh.png)

## find_skill 工具

host 侧注册了一个 `find_skill` 工具（`ctx.tools.register`，带 output schema）。模型可以按"用户想做的事"查全部已安装 skill——包括 74 个 `disable-model-invocation`、模型通常看不见的 user-only skill——返回名字、类别、说明和可直接输入的 `/命令`。

它只做推荐，不能替用户调用 user-only skill；中文按二元组匹配，所以一句口语描述就能命中相应的 skill。
- 侧栏「Skill Atlas」图标打开维护面板：收藏、改类别、增删别名、新建类别

## 面板

侧栏图标 → 整页面板。左栏是类别（含数量，未分类标黄），右栏是该类 skill 行：

- ☆ / ★：收藏（写 `pinned`，类别内排最前）
- 每行显示「最近 N 天前 / 未用过」；列表头可在「最近使用」与「名称」之间切换排序
- 筛选 chips：全部 / 收藏 / 用过 / 未用过 / 隐藏（只在有隐藏项时出现），可与类别、搜索叠加
- 搜索按空格分词，词与词之间是"且"；`/` 聚焦搜索框，`Esc` 清空
- `/` 菜单在「常用」之后多一个「收藏」入口，点进去是全部收藏（0 收藏时不显示）
- 标题栏显示「总数 · 收藏 · 用过」——哪些 skill 从没被碰过一眼可见
- 右侧下拉：改类别（写 `cat`）
- 别名 chip 上的 ×：删除；输入框回车：新增
- 左栏底部「+ 新建类别」：就地输入名称，回车创建（id 自动生成，中文名也行），创建后自动切到新类别
- **双击类别名**：就地改名 + 加一句说明；点空白 / `Esc` 退出
- 只允许两层：在某个类别下创建时默认作为它的子类；顶层永远只有父类，子类缩进显示
- 子类的 skill 计数会并入父类；展开父类时先列出子类，顶部一行显示完整层级

顶部「AI 增强」行有三个整理动作（别名建议 / 找重复 / 能力摘要）。运行时有进度条和骨架屏，
结果卡片可点 ×、按 `Esc` 或点列表空白收起；**状态存在组件外**，切走再回来进度和结果都还在。

所有写入走 `POST /api/skill-atlas/catalog`：host 校验类别合法性 + 原子替换（临时文件 + rename），
校验失败时面板顶部显示原因、磁盘文件不动。面板只做维护，日常查找仍然走 `/`。

![Skill Atlas 维护面板](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/panel.zh.png)

## 从哪进

| 入口 | 做什么 |
|---|---|
| `/` 菜单 | 按类别找技能；收藏与最近用过的在前 |
| 侧栏 **Skill Atlas** 面板 | 类别、别名、收藏、隐藏 |
| `find_skill` 工具 | 模型按你描述的任务查 skill，并推荐 `/命令`，不替你调用 |
| `/skill-sync` | AI 关闭时，手动归类未分类的 skill |
| 自动归类 | 新装的 skill 由模型归位并生成别名，不需要操作 |
| 新类别提案 | 现有类别装不下一批 skill 时，模型提议新类别；确认后才创建 |

## 设置

**设置 → Skill Atlas**（`settings.section`）里有全部用户可配置项：

| 项 | 说明 |
|---|---|
| AI 增强 | 总开关；关闭后所有模型相关能力同时失效，面板顶部会明说 |
| 自动归类新 skill | 新 skill 交给模型归类 + 生成别名 |
| 语义兜底查找 | `/` 零命中时让模型猜一个 |
| 整理建议 | 别名建议 / 找重复 / 能力摘要 |
| 模型 | 留空跟随默认；可填 `provider/model` 指定更便宜的 |
| 每日调用上限 | 所有模型调用之和，超出静默退回字面匹配 |


## 安装

在 **插件 → 添加插件** 里输入 `dsh-skill-atlas`，点**安装**。中国大陆若用镜像源安装报错，见下方[镜像源说明](#镜像源说明)：

![通过添加插件对话框安装 dsh-skill-atlas](https://raw.githubusercontent.com/pillumina/dsh-skill-atlas/main/docs/images/add-plugin.zh.png)

或用命令行：

```bash
dsh plugin --profile web add dsh-skill-atlas
```

`web` 换成你的 profile 名。之后更新用 `dsh plugin --profile web update dsh-skill-atlas`。

git 地址或本地目录也行：

```bash
dsh plugin --profile web add github:pillumina/dsh-skill-atlas
dsh plugin --profile web add /path/to/dsh-skill-atlas
```

无需构建，无需重启。每个 [Release](https://github.com/pillumina/dsh-skill-atlas/releases) 附了一段 30 秒的演示视频。

### 镜像源说明

npmmirror 上这个包的首发占位版本（`0.0.0-stage`）暂时无法通过 pnpm 下载，报错为 `numeric field was not a number`。这是镜像端的同步问题，不影响 npmjs.org。在镜像修好之前，在 profile 目录下建一个 `.npmrc` 直连官方源：

```bash
echo 'registry=https://registry.npmjs.org' > ~/.dsh/profiles/web/.npmrc
```

把 `web` 换成你的 profile 名。

### 首次使用

- 插件只播种 8 个类别，不预置任何 skill。首次安装后所有 skill 先落在「未分类」，AI 开启时由后台分批归类。
- AI 增强开启且配置了默认模型时，新 skill 会在后台分批归类，不需要再操作。
- AI 关闭或没有默认模型时，跑一次 `/skill-sync` 手动归类。

## 内置 skill

装插件会同时注册两个 user-invocable skill：

- `/skill-sync`：把未分类的 skill 归进类别，现有类别都装不下时提议新建
- `/skill-update`：从 4 个 git 来源更新已装副本，带基线哈希、备份和显式 `--force`

## 结构

| 路径 | 作用 |
|---|---|
| `client.js` | 浏览器侧：注册 `/` source（`order: -1`，`drill` + `header` 定位条） |
| `index.js` | Host 侧：`GET /api/skill-atlas/catalog`（分类）+ `GET /api/skill-atlas/usage`（最近使用） |
| `catalog.json` | 插件自带副本（首次安装用） |
| `~/.dsh/skill-atlas/catalog.json` | **唯一真相**：类别 + 每个 skill 的 `cat` / `aliases` / `pinned` |
| `~/.dsh/skill-atlas/usage.json` | 插件自己维护的「最近使用」缓存，别手改 |
| `~/.dsh/skill-atlas/provenance.json` | 更新脚本的基线：来源、commit、内容哈希 |
| `tools/update-skills.mjs` | 从 git 来源更新已装 skill，带基线、备份、回滚 |
| `tools/pending.mjs` | 只读 diff：列出还没归类的 skill |
| `~/.dsh/skills/skill-sync/SKILL.md` | 归类流程（agent 执行，`/skill-sync`） |

面板和 host 都可能写 `catalog.json`（自动归类、提案接受、面板编辑）。写入前先校验，并用 revision 拒绝过期快照，冲突时客户端会基于最新目录重放一次。两边都**不碰任何 SKILL.md**。

## 改分类

直接编辑 `~/.dsh/skill-atlas/catalog.json`：

```json
"some-skill": { "cat": "deliver", "aliases": ["别名一", "别名二"], "pinned": true }
```

`cat` 取 8 个固定 id 之一（见 `catalog.json` 的 `categories`），`aliases` 是用户会怎么叫它，
`pinned: true` 让它在该类别里永远排第一。改动 30 秒内生效（客户端有 TTL 缓存），不用重启。

## 无感归类

新装 skill 不需要你动手：host 半在启动后、以及 `/` 菜单每次打开时（≥10 分钟一次）检查
`~/.dsh/skills` 里 catalog 没有的条目，凑一批交给默认模型（`ctx.llm` + `agentDefaultModel`），
要求返回严格 JSON（类别 + 2–3 个中文别名 + 一句依据），校验后原子写入。

- 只写**没有条目**或**仍是未分类**的 skill，`source: "auto"`，面板里带 `auto` 小标；你改过的条目永不被覆盖
- 模型说"拿不准"时记 `autoCheckedAt`，**24 小时后自动重试一次**，不会永远钉在未分类
- 插件/工作区级 skill（host 磁盘上看不到的那些）由 `/` 菜单发现后反向请求
  `POST /api/skill-atlas/classify` 补归类——两端看到的是同一份 catalog
- 没有默认模型 / 超时 / 返回不合法 → 静默跳过，回到 `/skill-sync` 手动流程

## 分类提案（不自动改分类树）

当一批 skill 归不进任何类别、落到「未分类」时，模型可以**建议**新增一个类别，但不会自己建：

- 提案卡显示在面板 AI 栏下方：标签、说明、要收的 skill、依据
- 「创建并归类」才真正写盘：新建类别 + 把这些 skill 移进去
- 「忽略」就把这组 skill 记为已分析，不再重复打扰
- 标签受命名约束（2–8 字、单概念、不允许「·」或引号），且不能和已有类别重名
- 归类本身仍然只能用已有类别 id —— 被约束的只是"不许替你做决定"

AI 增强关闭时这条通道不可用，但 **`/skill-sync` 手动流程有同样的决策**：先归入已有类别，剩下同主题 ≥2 个的才提议新类别（必须你确认），拒绝过的组合记进 `state.json` 不再重复问。

## 隐藏与用量

- 面板每行有「隐藏」：catalog 记 `hidden: true`，`/` 菜单、计数、别名、语义候选、`find_skill` 全部跳过它，文件不动；筛选里的「隐藏」chip 可以看回来并取消
- 设置页显示 **find_skill 调用**：次数、最近一次查询与返回的前三个 skill；没被调用过会明说（它没有 UI 入口，只能靠这个判断死活），旁边有「清除统计」
- 设置页显示**今日模型用量**：调用次数 + 输入/输出 token（来自 `stream` 的 `usage` 块，记在 `state.json` 的 `tokens`，跨天清零）
- 所有 `state.json` 写入（配额、token、未命中）走同一条队列，不会互相覆盖；catalog 的读改写也有单把锁，面板保存与后台自动归类不再打架

## AI 增强与开关

面板顶部有一个开关（默认开），控制**所有**模型调用：

| 能力 | 关闭后 |
|---|---|
| 新 skill 自动归类 | 不再归类，留在「未分类」 |
| `/` 语义兜底（零命中时"猜你在找"） | 只做字面匹配 |
| 整理建议（别名建议 / 找重复 / 能力摘要） | 按钮消失 |

关闭时顶部会显示「已关闭：新 skill 不会自动归类，/ 里也不会有语义猜测」，不是静默失效。

配置在 `~/.dsh/skill-atlas/config.json`（面板开关也会写它）：

```json
{ "ai": true, "autoClassify": true, "semanticSearch": true, "assist": true, "model": null, "dailyLimit": 200 }
```

- `model: "provider/model"` 固定用更便宜的模型；`null` 跟随默认模型
- 所有调用都关掉推理（`reasoningEffort: "none"`，不支持时自动重试一次不带该字段）
- `dailyLimit` 是每天所有模型调用之和；用量记在 `state.json`，跨天自动清零
- 零命中的搜索词只记在本地 `state.json`（最多 200 条），不出机器；「别名建议」用它当输入

## 更新已安装的 skill

入口是 `/skill-update`：它会先跑一次只读检查，把结果按状态和提交日期汇总，你确认后才动文件。
底层是 `tools/update-skills.mjs`——哈希、基线、备份这些确定性工作由脚本完成，没有单独的设置开关。

脚本负责从 4 个 git 来源（mattpocock / ibelick / ponytail / aico-ppt）更新拷贝到
`~/.dsh/skills` 的 skill。基线哈希记在 `~/.dsh/skill-atlas/provenance.json`，用来区分"上游变了"和"你本地改过"。

```bash
node tools/update-skills.mjs --check          # 只读报告（默认）
node tools/update-skills.mjs --pull --check   # 先 git pull --ff-only 再检查
node tools/update-skills.mjs --adopt          # 给"已和上游一致"的 skill 建立基线
node tools/update-skills.mjs --apply          # 只更新 updatable，逐个目录先备份
node tools/update-skills.mjs --apply --force a,b   # 用户点名时才允许覆盖 unknown/locally-modified
```

- 没有基线、或本地有改动 → 不会自动覆盖
- 上游删除 → 只报告，不动本地
- 安装位置是软链、或路径越界 → 跳过
- 备份落在 `~/.dsh/skills-backup/<时间戳>/<name>`
- 其他插件随包提供的 skill 跟那个插件版本走，应用内置的 skill 跟应用版本走，都不经这个脚本

## 排序

类别内顺序：`pinned` → 最近使用 → 字母序。

「最近使用」由 host 从最新的 50 个 session 日志里挖（模型调用的 `skill` 工具 + 用户 `/name` 触发的
`<skill_content>`），只在后台增量扫描（mtime/size 变了才重读），路由永远返回上一份快照，
不阻塞 `/` 打开。没有 `zstd` 二进制时自动跳过，退化为字母序。

## 已知取舍（刻意不做）

- **面板里打开 SKILL.md 详情**：不做。SKILL.md 正文是给 agent 的执行指令，人看 `description` 就够；
  面板本身是低频路径（7 天内 0 pin / 0 提案 / 0 手改），而 `sidebarRight.openResource` 的地址构造
  离线不可测，错了就是"点了没反应"。真需要"用之前先弄懂"，让模型把 description 扩成三句话更值。
- **标签/多主类**：不做。一个 skill 一个主类，次要归属靠别名；多标签会把 `/` 变成第二个平铺命名空间。
- **三层以上分类树**：不做。只允许父类 + 子类两层；子类长大了就提级成顶层，菜单是选择器不是文件管理器。

## 验证

```bash
node tools/pending.mjs          # pending 应为 0
curl -s http://127.0.0.1:<GUI 端口>/api/skill-atlas/catalog   # 401 是正常的鉴权栅栏，浏览器内可用
```
