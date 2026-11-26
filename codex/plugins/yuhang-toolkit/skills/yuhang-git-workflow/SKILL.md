---
name: yuhang-git-workflow
description: 个人 git 工作规范（规则层，命令用法交给 GitButler 官方 skill）：工作区里的新工作用 GitButler（but），便于多 agent 并行；基线及以前的历史提交用原生 git（在独立 worktree 里）；按是否会冲突选 branch 或 worktree；提交和合并前同步目标分支；按完整功能整理提交；提交信息写成"总述 + 要点列表 + Co-Authored-By"。凡是要在 git 仓库里建分支、建 worktree、提交、整理/合并/拆分提交、写或改提交信息、改历史提交（revert、rebase、改旧提交信息）、合并到 main、在空仓库里做第一次提交时使用——包括用户只说"提交一下"、"commit"、"整理下提交"、"开个分支"、"合进 main"、"并行做这几件事"。与 GitButler 官方 skill 冲突时以本 skill 为准。
---

# Git 工作规范

本 skill 只定**规则**。`but` 的命令用法（ID 写法、提交选中的改动、冲突解决、拆分/移动提交等）以 **GitButler 官方 skill** 为准，本 skill 以它已安装为前提。

**两者冲突时以本 skill 为准。**最主要的一处：官方 skill 要求所有写操作都用 `but`，本 skill 规定基线及以前的历史用原生 git（见 1.2）。

## 0. 开始前检查（每个会话做一次）

1. **GitButler CLI**：运行 `but --version`。
   - 找不到命令：告诉用户需要先安装 GitButler CLI（见 https://docs.gitbutler.com/cli-overview ），**停下来等用户处理**。用户明确同意时，才可以本次先用原生 git 工作。
2. **官方 skill**：运行 `but skill check`，看输出里有没有当前 agent 对应的那一条：
   - Claude Code：`Claude Code (global)`，位置 `~/.claude/skills/gitbutler`；
   - Codex：`Agent Skills (global)`，位置 `~/.agents/skills/gitbutler`。

   没有对应的那一条（或输出 `No GitButler skill installations found`）时，告诉用户并给出安装命令，**停下来等用户处理**，没经用户同意不要自己安装（会写入全局配置）：
   - Claude Code：`but skill install --global`
   - Codex：`but skill install --global --path ~/.agents/skills/gitbutler`

   标记为过期（版本和 `but` 不一致）时，提示用户运行 `but skill check --update`，可以继续工作。
3. **加载官方 skill**：确认已安装后，加载它（它的名字是 `but`：Claude Code 里显示为 `gitbutler`，Codex 里用 `$but`）；当前环境加载不了时，直接读上面位置里的 `SKILL.md`。之后所有 `but` 命令的写法都按它来。

检查通过后，在回复里用一句话说明（例如"GitButler 0.23.2 和官方 skill 已就绪"），然后开始工作。

## 1. 什么时候用 `but`，什么时候用 `git`

GitButler 的用途是**让多个 agent 在同一个仓库里并行做新工作**。所以按改动所处的位置来选：

| 改动所在位置 | 用什么 |
|---|---|
| 工作区里的新工作：未提交的改动、工作区 branch 上（基线之上）的提交、新建并行 branch 或 worktree | **`but`** |
| 基线及以前的提交（已进入目标分支，例如 `main`）、没挂进工作区的其它分支、tag、历史查询 | **`git`** |

**怎么判断基线**：`but status` 最底下的 `┴ <sha> (common base, …)` 那一行就是基线。这个提交以及它之前的历史都属于 `git` 的范围（`but` 也会拒绝修改它们）。

### 1.1 新工作：用 `but`

- 新工作的提交、建分支、整理提交都用 `but`，具体写法按官方 skill。
- 工作区挂着两个及以上 branch 时，主目录的 `HEAD` 是 `gitbutler/workspace`。**在主目录里不能运行任何会写 HEAD 的原生 git 命令**（commit、reset、rebase、merge、cherry-pick、revert、stash、checkout/switch 分支），否则会破坏工作区。

### 1.2 基线及历史：用 `git`，在独立的 git worktree 里操作

主目录被 GitButler 占着，所以修改历史要另开一个目录，只在那里用原生 git：

```bash
git worktree add ../<仓库名>-history main   # 检出目标分支（或要改的那个旧分支）；必须建在仓库目录外面
cd ../<仓库名>-history
git revert <旧提交> / git rebase … / git commit --amend …   # 正常用 git
cd -                                          # 回到主目录
but pull                                      # 把工作区的并行 branch 变基到新的基线上
git worktree remove ../<仓库名>-history        # 用完清理
```

- 这种 worktree 只用于改基线或历史；并行的新工作用 `but worktree new`（见第 2 节）。
- 改写**已推送**的历史（rebase、reset、amend 已推送的提交、force push）之前，先问用户。
- 只读的历史查询（`git log`、`git show`、`git blame`、`git diff`、`git bisect`）在哪里都可以直接用。

### 1.3 通用

- 多个 agent 可能同时在这个仓库工作：**只动本会话自己的改动和分支**，除非用户明确要求。
- 不要 push、不要开 PR，除非用户要求。
- `but` 不可用（没装、命令失败、用户要求用 git）时退回原生 git，并告诉用户。

## 2. 默认用 branch，会冲突时用 worktree

GitButler 的并行 branch **共享同一个工作目录**，改动按文件/代码块分配给各自的 branch。所以：

- **默认：每个独立任务用一个自己的 GitButler branch。**
- **以下情况改用 `but worktree new <分支>`**（独立目录，互不干扰）：
  - 预计要和其他并行任务**改同一批文件**，尤其是同一段代码；
  - 需要在干净环境里**跑构建或测试**，不能被别的 agent 的未提交改动影响；
  - **大范围重构、重命名、格式化**，会碰到大量文件；
  - 需要基于和当前工作区不同的起点。
- 不要用 `git worktree add`（那是 1.2 改历史用的），也不要用 agent 工具自带的 worktree 隔离（Claude Code 的 worktree 隔离、Codex 的 worktree 模式等）来做并行新工作。
- 判断不清楚会不会冲突时，先 `but status -f` 看其他 branch 碰了哪些文件：有交集就用 worktree，没有就用 branch。
- 开工前在回复里用一句话说明选了 branch 还是 worktree、为什么。

## 3. 提交和合并前：同步目标分支

GitButler 记录的基线**不会自动跟上**目标分支：别的 agent 或用户合并到 `main` 之后，`but status` 显示的仍是旧基线。所以：

- **以下情况先运行 `but pull --check`**（只检查、会 fetch，不改分支）：
  - 可能有其他 agent 或用户也在往这个仓库提交、合并；
  - 距离上次查看工作区已经过了一段时间；
  - **准备 `but merge` 之前，必须检查。**
- 有 `Incoming: N new commits`（N > 0）时，先 `but pull`，再提交或合并。
- 合并进目标分支用 `but merge <分支>`：目标分支**没有远端**时只移动本地分支，**有远端时会直接推送**，所以只在用户要求时才做。

## 4. 空仓库（还没有任何提交）

第一个提交只能直接落在当前分支上（写法见官方 skill）。另外：

- **提交前一刻**确认仓库仍是空的：`git rev-parse -q --verify HEAD` 没有输出才继续；已经有提交了（别人刚提交过），就先 `but pull`，再按正常流程提交到 branch。
- **提交后**确认没有覆盖别人的历史：`git log --oneline --all` 里不应出现你不认识的、脱离了分支的提交。发现异常就停下来告诉用户。

## 5. 提交粒度：一个完整功能一个提交

- **一个提交 = 一个完整、可独立理解的功能或修复**：实现、对应测试、相关文档放在同一个提交里。
- **不要**拆出过于细碎的提交（"改个变量名"、"补个分号"、"修上一个提交的 typo"、"添加测试"单独成提交）。
- 后续的小修补，如果明显属于某个**还没推送**的本地提交，就并进那个提交（`but amend` / `but squash`）。
- 真正**不相关**的改动才分开提交；同一个文件里混了不相关的改动，按代码块分开。
- **已推送、已评审或别人共享的历史**不要改写；要改的话先问用户。

## 6. 提交信息格式

```
<总述：一句话说清这个提交做了什么>

- <核心要点 1>
- <核心要点 2>
- <核心要点 3>

Co-Authored-By: <agent 名称或模型名> <noreply 邮箱>
```

- **总述**：一行，简短明确，说"做了什么"，不超过约 50 个字符（中文约 25 字），不加句号。用仓库现有提交的语言（看 `git log --oneline -10`），没有惯例就用中文。
- **要点列表**：2–5 条，每条一行，说核心改动和关键原因或决定；不罗列每个文件，不写过程。改动很小、总述已经说清楚时可以省略。
- **署名**：改动由 agent 编写时，末尾空一行加 `Co-Authored-By`：
  - 当前会话的系统说明里给出了署名要求时，以它为准（Claude Code 会给出，例如 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`）；
  - 没有给出时，Claude 用 `Co-Authored-By: Claude <noreply@anthropic.com>`，Codex 用 `Co-Authored-By: Codex <noreply@openai.com>`，能确定模型名的话写上模型名；
  - 纯由用户手写的改动不加。
- **传入方式**：用 `-F -` 从标准输入传完整信息。不要用多个 `-m`：以 `- ` 开头的要点行会被当成命令参数，提交会失败。

```bash
printf '%s\n' '<总述>' '' '- <要点1>' '- <要点2>' '' 'Co-Authored-By: ...' \
| but commit -b <分支> -F - <改动ID或路径...>
```

- 改已有提交的信息：`but reword` 不支持 `-F`，用 `--message="$msg"` 一次传完整信息，并且**目标必须是提交 ID**（传分支名会变成给分支改名）。

## 7. 完成后

用一两句话告诉用户：用了哪个 branch 或 worktree、产生了几个提交（附总述）、有没有没提交的改动、有没有合进目标分支。不要额外 push。
