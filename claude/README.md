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
- `skills/yuhang-git-workflow`：git 工作规范。工作区里的新工作用 GitButler（`but`），便于多 agent 并行；基线及以前的历史提交用原生 git，在独立的 git worktree 里改，改完运行 `but pull`；默认每个任务开一个并行 branch，会冲突时改用 `but worktree`；一个完整功能对应一个提交；提交信息写成"总述 + 要点列表 + Co-Authored-By"；提交和合并前先 `but pull --check` 同步目标分支；空仓库第一次提交的处理方法。和 GitButler 官方 skill 冲突时以本 skill 为准。`but` 的命令用法由官方 skill 负责，需要另外安装（见根目录 README 的"依赖"）。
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
- 改了 skill 后，同步修改 `../codex/` 里的对应版本。
- 改完后升级 `version`，在 Claude Code 中运行 `/plugin marketplace update yuhang-claude-plugin` 拉取更新。

## 校验

```
claude plugin validate claude
```
