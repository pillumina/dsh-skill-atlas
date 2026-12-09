---
name: skill-update
description: 从 git 来源更新已安装的 skill 副本（带基线哈希、备份、可回滚）。当用户说「更新 skill」「检查 skill 更新」「同步上游 skill」时使用。
disable-model-invocation: true
---

# 更新已安装的 skill

脚本：`/Users/daisy/projects/dsh-skill-atlas/tools/update-skills.mjs`

已装 skill 是纯拷贝，没有 `.git`。脚本用 `~/.dsh/skill-atlas/provenance.json` 记住每个 skill 安装/采纳时的内容哈希，用来区分三种"不一样"：上游变了、你本地改了、没有基线。**没有基线时绝不覆盖。**

## 步骤

1. 只读检查：

   ```bash
   node /Users/daisy/projects/dsh-skill-atlas/tools/update-skills.mjs --check --json
   ```

   `report.skills[].status` 取值：

   | status | 含义 | 允许的动作 |
   |---|---|---|
   | `updatable` | 上游变了，你本地没改过 | `--apply` |
   | `up-to-date` | 已最新 | 无 |
   | `matching-no-baseline` | 和上游完全一致，但没记录 | `--adopt` |
   | `unknown` | 和上游不一致，且没有基线 | 只能 `--force <name>`，且必须用户点名 |
   | `locally-modified` | 有基线，但你本地改过 | 只能 `--force <name>`，且必须用户点名 |
   | `upstream-missing` | 上游删了这个 skill | 不动本地，只报告 |
   | `symlink` | 安装位置是软链 | 跳过，不覆盖 |
   | `upstream-only` | 上游有、本地没装 | 不自动安装 |

2. 把结果按状态汇总给用户。不要贴全量列表。报告会给出每个来源的 HEAD 提交与日期，以及有基线时"上游 vs 本地基线"的日期差（落后 N 天）。

   默认一次检查全部 4 个来源。只想看一个仓时加 `--repo ponytail`，可逗号分隔多个。

3. **先建立基线**：如果有 `matching-no-baseline`，建议跑一次

   ```bash
   node /Users/daisy/projects/dsh-skill-atlas/tools/update-skills.mjs --adopt
   ```

   它只记录"已经和上游一致"的，不写 skill 内容。

4. **更新**：有 `updatable` 时，向用户确认后执行

   ```bash
   node /Users/daisy/projects/dsh-skill-atlas/tools/update-skills.mjs --apply
   ```

   每个被更新的目录会先整份备份到 `~/.dsh/skills-backup/<时间戳>/<name>`。

5. **强制覆盖**只在用户点名具体 skill 时用：

   ```bash
   node /Users/daisy/projects/dsh-skill-atlas/tools/update-skills.mjs --apply --force name1,name2
   ```

   仍然会备份。**不要替用户猜哪些该强制。**

6. 想先拉取上游再检查，加 `--pull`（对每个来源执行 `git pull --ff-only`，失败会报告，不会中断其他来源）。

## 边界

- 只管 4 个 git 来源：`mattpocock-skills`、`ibelick-skills`、`ponytail`、`aico-ppt`
- **guizang 的 4 个 skill 跟插件版本走**，`office` / `dsh-doc` 跟应用版本走，不要用这个脚本碰它们
- 没有来源记录的已装 skill 不会出现在报告里；想纳入，先从对应仓库重新导入一次
- 脚本从不删除 skill；`upstream-missing` 只报告
- 用户没确认前不要执行 `--apply`；任何 `--force` 都必须来自用户点名
