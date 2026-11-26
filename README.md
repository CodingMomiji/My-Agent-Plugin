# yuhang 的 agent 插件仓库

存放个人的 skill、hook 和工具。每个插件都维护两个版本：

| 目录 | 平台 | 说明 |
|---|---|---|
| [claude/](claude/) | Claude Code | 插件市场 `yuhang-claude-plugin`，见 [claude/README.md](claude/README.md) |
| [codex/](codex/) | OpenAI Codex | Codex 版，见 [codex/README.md](codex/README.md) |

## 约定

- 两边的插件名、skill 名、版本号保持一致。功能改动要两边同步，并在同一个提交里完成。
- `skills/` 下的全部文件和 `hooks/*.js` 是两边共享的，内容必须完全一致，所以要写成两个平台都能用的通用内容。平台差异只放在各自的清单文件和 `hooks/hooks.json` 里，具体区别见 [codex/README.md](codex/README.md)。
- 提交前运行检查脚本，确认两边同步（版本号一致、共享文件一致）：

  ```powershell
  node scripts/check-sync.js
  ```

## 现有插件

| 插件 | 内容 |
|---|---|
| `yuhang-toolkit` | `yuhang-git-workflow`：git 工作规范（GitButler 并行工作，基线及历史用 git，按功能提交，"总述 + 要点"格式的提交信息）；配套的 git 命令检查 hook |
