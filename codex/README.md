# yuhang-codex-plugin（Codex 版）

本目录是 OpenAI Codex 插件市场 `yuhang-codex-plugin`，和 `../claude/` 的 Claude Code 版保持功能一致。

## 目录结构（Codex 原生格式）

```
.agents/plugins/marketplace.json     # 市场清单
plugins/
  yuhang-toolkit/
    .codex-plugin/plugin.json        # 插件清单（"skills": "./skills/"）
    skills/<skill-name>/SKILL.md     # 与 claude 版共享，内容必须一致
    hooks/hooks.json                 # Codex 专用写法（见下）
    hooks/*.js                       # 与 claude 版共享，内容必须一致
```

## 和 Claude 版的区别

| 项目 | Claude Code | Codex |
|---|---|---|
| 市场清单 | `.claude-plugin/marketplace.json` | `.agents/plugins/marketplace.json`，`source` 为对象 |
| 插件清单 | `.claude-plugin/plugin.json` | `.codex-plugin/plugin.json`，需写 `"skills": "./skills/"` |
| hook 命令 | 支持 `args`，但两边统一用 `command` 字符串 | **不支持 `args`**（会被静默丢弃），只能把参数写进 `command` |
| 插件根目录变量 | `${CLAUDE_PLUGIN_ROOT}` | `${PLUGIN_ROOT}`（也认 `${CLAUDE_PLUGIN_ROOT}`） |
| shell 工具的 matcher | `Bash\|PowerShell` | `Bash`（shell 和 exec_command 都匹配为 Bash） |
| hook 信任 | 安装即生效 | 首次使用要在 Codex 里审核并信任；**脚本每次改动后都要重新信任** |
| 显式调用 skill | `/yuhang-toolkit:yuhang-git-workflow` | `$yuhang-toolkit:yuhang-git-workflow`（桌面版用 `@`） |
| slash 命令、子 agent | 插件里有 `commands/`、`agents/` | 插件不支持，需要的话改写成 skill |

## 安装

```powershell
codex plugin marketplace add D:/Work/Repo/my-claude-plugin/codex
codex plugin add yuhang-toolkit@yuhang-codex-plugin
```

`codex` 不在 PATH 上时，用 Codex 桌面版自带的命令行（路径见 `~/.codex/config.toml` 里的 `CODEX_CLI_PATH`）。

装好后在 Codex 里审核并信任 `yuhang-toolkit` 的 hook（CLI 里运行 `/hooks`），否则 hook 不会运行。

建议同时安装 GitButler 官方 skill（负责 `but` 命令用法，随 `but` 版本更新；规则冲突时以 `yuhang-git-workflow` 为准）：运行 `but skill install --global`，按提示选择 Codex 格式。

## 更新

改完后升级 `.codex-plugin/plugin.json` 的 `version`（和 claude 版保持一致），重新运行 `codex plugin add yuhang-toolkit@yuhang-codex-plugin`，然后在 Codex 里重新信任 hook。
