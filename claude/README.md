# yuhang-claude-plugin（Claude Code 版）

本目录是 Claude Code 插件市场 `yuhang-claude-plugin`。Codex 版放在 `../codex/`，两边保持功能一致。

## 目录结构

```
.claude-plugin/
  marketplace.json        # 市场清单：列出本仓库里的所有插件
plugins/
  yuhang-toolkit/             # 一个插件
    .claude-plugin/
      plugin.json         # 插件清单
    skills/<skill-name>/SKILL.md   # skill（可带 scripts/、references/ 等）
    commands/<name>.md    # slash 命令
    agents/<name>.md      # 子 agent
    hooks/hooks.json      # （可选）hooks
    .mcp.json             # （可选）MCP 服务器
```

## 现有内容

**yuhang-toolkit**
- `skills/yuhang-git-workflow`：git 工作规范。工作区里的新工作用 GitButler（`but`），便于多 agent 并行；基线及以前的历史提交用原生 git，在独立的 git worktree 里改，改完运行 `but pull`；默认每个任务开一个并行 branch，会冲突时改用 `but worktree`；一个完整功能对应一个提交；提交信息写成"总述 + 要点列表 + Co-Authored-By"；提交和合并前先 `but pull --check` 同步目标分支；空仓库第一次提交的处理方法。和 GitButler 官方 skill 冲突时以本 skill 为准。
- `hooks/git-guard.js`（PreToolUse，匹配 Bash 和 PowerShell 工具；脚本与 Codex 版共用）：会跟踪命令里的 `cd`、`Set-Location`、`git -C` 和 `but -C`，按命令实际运行的目录判断：
  - **原生 git**：
    - 在 HEAD 为 `gitbutler/workspace` 的目录里，拦截所有会写 HEAD 的原生 git 命令；
    - 在其他仓库目录里，新工作类命令（commit、新建分支、stash）只提醒改用 `but`，历史类命令（revert、rebase、amend 等）不管；
    - 在用来改历史的 git worktree 里，什么都不管。
  - **but**：
    - 拦截 `commit`/`move`/`pick` 带 `-s`（它是 `--switch`，不是 signoff）；
    - 拦截基线落后于目标分支时的 `but merge`，要求先 `but pull`；
    - 提醒：合并前检查、空仓库第一次提交、基线落后时提交、提交没写明改动、写操作接了管道，以及提交信息规范。

  需要 `node`。

建议同时安装 GitButler 官方 skill（负责命令用法，随 `but` 版本更新）。它写入全局配置，按需自行安装：

```powershell
but skill install --global
```
- `skills/hello`：示例 skill。

## 安装

在 Claude Code 中添加本地市场并安装插件：

```
/plugin marketplace add D:/Work/Repo/my-claude-plugin/claude
/plugin install yuhang-toolkit@yuhang-claude-plugin
```


## 添加内容

- **新 skill**：在 `plugins/yuhang-toolkit/skills/` 下新建目录，写 `SKILL.md`（frontmatter 含 `name`、`description`）。
- **新插件**：在 `plugins/` 下新建目录和 `.claude-plugin/plugin.json`，再在 `.claude-plugin/marketplace.json` 的 `plugins` 数组里登记。
- 改了 skill 或脚本后，同步修改 `../codex/` 里的对应版本。
- 改完后升级 `version`，在 Claude Code 中运行 `/plugin marketplace update yuhang-claude-plugin` 拉取更新。

## 校验

```
claude plugin validate claude
```
