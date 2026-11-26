# yuhang-codex-plugin（Codex 版）

本目录是 OpenAI Codex 插件市场 `yuhang-codex-plugin`，和 `../claude/` 的 Claude Code 版保持功能一致。

## 目录结构（Codex 原生格式）

```
.agents/plugins/marketplace.json     # 市场清单
plugins/
  yuhang-toolkit/
    .codex-plugin/plugin.json        # 插件清单（"skills": "./skills/"）
    skills/<skill-name>/SKILL.md     # 与 claude 版共享，内容必须一致
```

## 和 Claude 版的区别

| 项目 | Claude Code | Codex |
|---|---|---|
| 市场清单 | `.claude-plugin/marketplace.json` | `.agents/plugins/marketplace.json`，`source` 为对象 |
| 插件清单 | `.claude-plugin/plugin.json` | `.codex-plugin/plugin.json`，需写 `"skills": "./skills/"` |
| 显式调用 skill | `/yuhang-toolkit:yuhang-git-workflow` | `$yuhang-toolkit:yuhang-git-workflow`（桌面版用 `@`） |
| slash 命令、子 agent | 插件里有 `commands/`、`agents/` | 插件不支持，需要的话改写成 skill |

以后如果要加 hook，注意两边的差异：

| 项目 | Claude Code | Codex |
|---|---|---|
| hook 命令 | 支持 `args` | **不支持 `args`**（会被静默丢弃），参数只能写进 `command` 字符串 |
| 插件根目录变量 | `${CLAUDE_PLUGIN_ROOT}` | `${PLUGIN_ROOT}`（也认 `${CLAUDE_PLUGIN_ROOT}`） |
| shell 工具的 matcher | `Bash`，Windows 上还有 `PowerShell` | `Bash`（shell 和 exec_command 都匹配为 Bash），命令可能是数组 |
| hook 信任 | 安装即生效 | 要在 Codex 里审核并信任，**脚本每次改动后都要重新信任** |

## 安装

```powershell
codex plugin marketplace add D:/Work/Repo/my-claude-plugin/codex
```
```powershell
codex plugin add yuhang-toolkit@yuhang-codex-plugin
```

`codex` 不在 PATH 上时，用 Codex 桌面版自带的命令行（路径见 `~/.codex/config.toml` 里的 `CODEX_CLI_PATH`）。

GitButler 官方 skill 也要装（见根目录 README 的"依赖"）：

```powershell
but skill install --global --path ~/.agents/skills/gitbutler
```

## 更新

改完后升级 `.codex-plugin/plugin.json` 的 `version`（和 claude 版保持一致），重新运行 `codex plugin add yuhang-toolkit@yuhang-codex-plugin`。
