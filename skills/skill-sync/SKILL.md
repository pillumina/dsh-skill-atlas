---
name: skill-sync
description: 手动整理 / 菜单里的技能分类：把未分类的 skill 归入已有类别，或向用户提议新建类别（dsh-skill-atlas 插件的 catalog.json）。当 / 菜单里出现「未分类 N」、刚装了一批 skill、或 AI 增强关闭时使用。
disable-model-invocation: true
---

# 同步技能分类

`/` 菜单顶部那一组「技能类别」来自 `~/.dsh/skill-atlas/catalog.json`。这个文件是唯一真相，由本流程维护；`dsh-skill-atlas` 插件只读不写。

AI 增强开启时，插件会自动归类，并可能给"新类别提案"；本流程用于：AI 关闭、模型不可用、你想复查、或想给已有条目补别名。**手动流程和自动流程遵守同一套规则**。

## 步骤

1. 拉取当前状态：

   ```bash
   node /Users/daisy/projects/dsh-skill-atlas/tools/pending.mjs --json
   ```

   - `categories`：当前类别（含子类），分类只能从这份列表里选 `id`
   - `pending`：需要处理的 skill——既包括还没进 catalog 的，也包括 **catalog 里仍挂在 `misc` 的**
   - `descriptions`：部分 pending 没有本地 SKILL.md（插件/内置 skill），用这里的说明归类
   - `stale`：磁盘上已不存在的条目，**不要删**（插件、内置、工作区级 skill 不在扫描范围）

2. **先归类**：对每个 pending 读 `SKILL.md` 的 `description`（只看这个，不读正文）；没有本地文件的，用 `descriptions` 里宿主记录的那份说明，不要去找文件。

   - 优先落到最具体的**子类**，其次父类
   - 都合适才用 `misc`
   - 写 2–3 个中文别名（口语、2–6 字，不要用「·」并列近义词，不要照抄名字）
   - 写入 `~/.dsh/skill-atlas/catalog.json` 的 `skills`：

     ```json
     "新skill名": { "cat": "design", "aliases": ["别名一", "别名二"] }
     ```

3. **剩下归不进去的，走"归档 or 新建"决策**：

   - 把归不进去的 skill 按主题分组
   - **同一主题 ≥ 2 个**，且现有类别都明显不合适 → 向用户提议一个新类别：
     - 标签（2–6 字、单概念、不许「·」/引号/括号）
     - 一句说明
     - 建议的父类（必须是现有顶层类别，或 null；只允许两层）
     - 要收哪些 skill、依据是什么
     - **必须等用户确认**，不要自己建
   - 用户同意 → 在 `categories` 里加 `{ id, label, description, aliases: [], parent? }`，把这些 skill 的 `cat` 指向新 id
   - 用户拒绝 → 全部放 `misc`，并把这次决策记进 `~/.dsh/skill-atlas/state.json`：

     ```json
     "syncDeclined": ["skillA|skillB"]
     ```

     （签名 = skill 名排序后 `|` 连接；下次出现同一组就直接跳过，不再问）
   - **只有 1 个** → 放 `misc`，不要为单个 skill 建类别

4. 重跑 `pending.mjs` 确认 `pending (0)`，然后告诉用户：改了哪几个、归到哪类、有没有新建类别。

## 类别

| id | 标签 | 收什么 |
|---|---|---|
| `design` | 设计 | 界面/审美/截图/视频实拍/无障碍/SEO/动画 |
| `deliver` | 交付 | 网页、PPT、Office 文档、排版、向导 |
| `writing` | 写作 | 文案、润色、复述、技术写作、语气档案 |
| `eng` | 工程 | 写码、评审、调试、测试、架构、验证 |
| `method` | 方法 | `principle-*` 24 个、领域建模、拷问、拆解、规划 |
| `research` | 调研 | 调研、解释「为什么/怎么工作」、参考入库 |
| `meta` | 整理 | 交接、补课、复盘、回忆、知识整理 |
| `misc` | 未分类 | 暂时判断不了的 |

用户可能新建过类别和子类（如「科研」下的「科研写作」）；`categories` 里有的都算数，按 `label`、`description`、`aliases` 判断。子类通过 `parent` 挂在父类下，只允许两层。

## 约束

- 归类只能选已有类别 id；**新建类别必须经用户确认**，且要过命名规则
- 一个 skill 只归一个主类；次要归属靠别名表达，不新增字段
- **绝不修改任何 SKILL.md**，也不改插件目录里的 `catalog.json` 副本
- `pending` 为空时不要跑模型、不要改文件，直接回「已同步」
