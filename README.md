# yuhang 的 agent 插件仓库

存放个人的 skill 和工具。每个插件都维护两个版本：

| 目录 | 平台 | 说明 |
|---|---|---|
| [claude/](claude/) | Claude Code | 插件市场 `yuhang-claude-plugin`，见 [claude/README.md](claude/README.md) |
| [codex/](codex/) | OpenAI Codex | Codex 版，见 [codex/README.md](codex/README.md) |

## 约定

- 两边的插件名、skill 名、版本号保持一致。功能改动要两边同步，并在同一个提交里完成。
- `skills/` 下的全部文件是两边共享的，内容必须完全一致，所以要写成两个平台都能用的通用内容。平台差异只放在各自的清单文件里，具体区别见 [codex/README.md](codex/README.md)。
- 尽量只用 skill 实现功能，不加 hook：两个平台的 hook 格式和信任机制不同，加了就要分别维护和测试。
- 提交前运行检查脚本，确认两边同步（版本号一致、共享文件一致）：

  ```powershell
  node scripts/check-sync.js
  ```

## 现有插件

| 插件 | 内容 |
|---|---|
| `yuhang-toolkit` | `yuhang-git-workflow`：git 工作规范（GitButler 并行工作，基线及历史用 git，提交和合并前同步，按功能提交，"总述 + 要点"格式的提交信息） |

## 依赖

`yuhang-git-workflow` 只定规则，`but` 的命令用法交给 GitButler 官方 skill。两个平台都要装：

```powershell
but skill install --global
```
```powershell
but skill install --global --path ~/.agents/skills/gitbutler
```

第一条在 Claude Code 里装到 `~/.claude/skills/gitbutler`（不交互运行时按检测到的 agent 选位置）；第二条装到 Codex 读取的 `~/.agents/skills`。`but` 升级后运行 `but skill check --update` 同步更新。
