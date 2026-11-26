---
name: yuhang-git-workflow
description: 个人 git 工作规范：工作区里的新工作用 GitButler（but）管理，便于多 agent 并行；基线及以前的历史提交用原生 git（在独立 worktree 里）；按是否会冲突选 branch 或 worktree；按完整功能整理提交；提交信息写成"总述 + 要点列表 + Co-Authored-By"。凡是要在 git 仓库里建分支、建 worktree、提交、整理/合并/拆分提交、写或改提交信息、改历史提交（revert、rebase、改旧提交信息）、合并到 main、在空仓库里做第一次提交时使用——包括用户只说"提交一下"、"commit"、"整理下提交"、"开个分支"、"合进 main"、"并行做这几件事"。规定了与 GitButler 官方 skill 冲突时以本 skill 为准。
---

# Git 工作规范

## 0. 和 GitButler 官方 skill 的分工

- **本 skill 定规则**：什么时候用 `but`、什么时候用 `git`，以及提交粒度、提交信息、同步要求。
- **官方 skill 管命令用法**：它由 `but skill install` 安装，随 `but` 版本更新。已安装时，命令语法、ID 写法、冲突解决等细节以它为准；没安装时，查 `but skill reference`、`but skill concepts`、`but skill examples` 或 `but <命令> --help`。
- **两者冲突时以本 skill 为准**。最主要的一处：官方 skill 要求"所有写操作都用 `but`，不用 git"，本 skill 规定**基线及以前的历史用原生 git**（见 1.2）。
- `but` 每次输出"AGENT ACTION REQUIRED … but skill install"，说明官方 skill 没装。告诉用户一次即可；**没经用户同意不要自己安装**（会写入全局配置）。这个提示不影响命令执行。

## 1. 什么时候用 `but`，什么时候用 `git`

GitButler 的用途是**让多个 agent 在同一个仓库里并行做新工作**。所以按改动所处的位置来选：

| 改动所在位置 | 用什么 |
|---|---|
| 工作区里的新工作：未提交的改动、工作区 branch 上（基线之上）的提交、新建并行 branch 或 worktree | **`but`** |
| 基线及以前的提交（已进入目标分支，例如 `main`）、没挂进工作区的其它分支、tag、历史查询 | **`git`** |

**怎么判断基线**：`but status` 最底下的 `┴ <sha> (common base, …)` 那一行就是基线。这个提交以及它之前的历史都属于 `git` 的范围。`but` 也会拒绝修改已经进入基线的提交（例如对它 `but reword` 会报错）。

### 1.1 新工作：用 `but`

- 新工作的提交、建分支、整理提交，**都用 `but`**，不要用 `git commit`、`git checkout -b`、`git switch -c`、`git stash`。
- `but` 可以直接在普通 git 仓库里用，第一次运行会自动接管，不需要先初始化。
- 工作区挂着两个及以上 branch 时，主目录的 `HEAD` 是 `gitbutler/workspace` 合并提交。**在主目录里不能运行任何会写 HEAD 的原生 git 命令**（commit、reset、rebase、merge、cherry-pick、revert、stash、checkout/switch 分支），否则会破坏工作区。
- **提交时一定要指定改动**：在命令末尾写上改动 ID（来自 `but diff`）或路径（仓库根目录起的相对路径，或以 `/` 结尾的目录前缀）。不带改动的 `but commit`、`but absorb`、`but discard @` 会把工作区里**所有**未提交改动都带上，包括其他 agent 的。
- `but commit -b <分支>` 会在分支不存在时自动创建它，不需要先 `but branch new`。
- 常见误用：
  - **不要给 `but` 的写操作接管道**（`| tail`、`| head`、`| grep`）：管道的退出码取最后一个命令的，`but` 失败了也看不出来，后面用 `&&` 连着的命令照样会执行。要过滤输出，就单独再跑一次只读命令。
  - `-s` 是 `--switch`（会把其他 branch 全部从工作区卸下），不是 git 的 `--signoff`。不要给 `commit`、`move`、`pick` 加 `-s`。
  - 分支名不能作为位置参数（`but commit <分支>` 会失败，要用 `-b`）；`but amend` 必须带 `-t <目标>`。

### 1.2 基线及历史：用 `git`，在独立的 git worktree 里操作

主目录被 GitButler 占着，所以修改历史要另开一个目录，只在那里用原生 git：

```bash
git worktree add ../<仓库名>-history main   # 检出目标分支（或要改的那个旧分支）
cd ../<仓库名>-history
git revert <旧提交> / git rebase … / git commit --amend …   # 正常用 git
cd -                                          # 回到主目录
but pull                                      # 把工作区的并行 branch 变基到新的基线上
git worktree remove ../<仓库名>-history        # 用完清理
```

- 这种 worktree 只用于改基线或历史。**并行的新工作**仍然用 `but worktree new`（见第 2 节）。
- 改写**已推送**的历史（rebase、reset、amend 已推送的提交、force push）之前，先问用户。
- 只读的历史查询（`git log`、`git show`、`git blame`、`git diff <旧提交>`、`git bisect`）在哪里都可以直接用。
- 没有挂进工作区、也没有被 GitButler 管理的分支，可以直接用 git 操作。但不要在主目录里 checkout 它，应该在独立的 worktree 里做。

- 用来改历史的 worktree 必须建在仓库目录**外面**（如上面的 `../<仓库名>-history`）。建在仓库里面的话，主目录的 `but commit` 会把它当成改动提交进去。

### 1.3 提交和合并前：先同步目标分支

GitButler 记录的基线**不会自动跟上**目标分支（如 `main`）。别的 agent 或用户合并、提交到 `main` 之后，`but status` 底部显示的仍是旧基线。所以：

- **以下情况先运行 `but pull --check`**（只检查、会 fetch，不改任何分支）：
  - 可能有其他 agent 或用户也在往这个仓库提交、合并；
  - 距离上次查看工作区已经过了一段时间（例如中间做过较长的测试或调研）；
  - **准备 `but merge` 之前，必须检查。**
- 输出里有 `Incoming: N new commits`（N > 0）时，先 `but pull` 把工作区变基到新基线，再提交或合并。出现冲突就按官方 skill 的冲突解决流程处理，不确定时问用户。
- 基线不对时**不要用 `but config target` 去"刷新"**，更新基线就是 `but pull`。
- `but merge <分支>` 把分支合进目标分支：目标分支**没有远端**时只移动本地分支；**有远端时会直接推送**，所以只在用户要求时才做。

### 1.4 空仓库（还没有任何提交）

- 第一个提交只能直接落在当前分支上：`but commit -F - <路径...>`，**不带 `-b`**（带了会被拒绝）。它就是基线。
- **提交前一刻再确认仓库仍是空的**：`git rev-parse -q --verify HEAD` 没有输出才继续。如果已经有提交了（别人先提交了），就先 `but pull`，再按正常流程用 `-b` 提交到 branch 上。
- **提交后确认没有覆盖别人的历史**：`git rev-list --parents -n1 HEAD` 应该只有新提交自己的哈希（即根提交），并且 `git log --oneline --all` 里没有出现你不认识的、脱离了分支的提交。发现异常就停下来告诉用户，不要继续提交（需要的话用 `but undo` 撤销）。
- 之后的提交按正常流程放在 branch 上；需要进入 `main` 时，先按 1.3 检查，再 `but merge <分支>`。

### 1.5 通用

- 多个 agent 可能同时在这个仓库工作：**只动本会话自己的改动**，不要 commit、amend、squash、move、discard 别人的改动和分支，除非用户明确要求。操作被拒绝且提示里出现了你没改过的文件，说明你选中了别人的改动。
- 不要 push、不要开 PR，除非用户要求。
- 如果某个环境不允许用 `but`（没装、命令失败、用户要求用 git），再退回原生 git，并告诉用户。

## 2. 默认用 branch，会冲突时用 worktree

GitButler 的并行 branch **共享同一个工作目录**，改动按文件/代码块分配给各自的 branch。所以：

**默认：每个 agent 会话（每个独立任务）用一个自己的 GitButler branch。**

```
but diff                                       # 查看未提交改动和它们的 ID
but commit -b <分支名> -F - <改动ID或路径...>    # 分支不存在时自动创建；只提交本任务的改动
```

**以下情况改用 worktree**（独立目录，互不干扰）：

- 预计要和其他并行任务**改同一批文件**，尤其是同一段代码。
- 需要在干净环境里**跑构建或测试**，不能被别的 agent 的未提交改动影响。
- **大范围重构、重命名、格式化**，会碰到大量文件。
- 需要基于和当前工作区不同的起点（`--above <分支或提交>`）。

```
but worktree new <分支名>          # 建在 ~/.gitbutler-worktrees/<仓库名>/<分支名>
cd <输出里的路径>                    # 之后在该目录里改；提交时不带 -b，会落在该 worktree 的分支上
but worktree remove <分支名>        # 完成合并后清理
```

- 并行新工作用 `but worktree new`，**不要用 `git worktree add`**（那是第 1.2 节改历史用的），也不要用 agent 工具自带的 worktree 隔离（Claude Code 的 worktree 隔离、Codex 的 worktree 模式等）。否则这个 worktree 不会建在新工作的 branch 上，不便于 GitButler 统一管理。
- 判断不清楚会不会冲突时：先 `but status -f` 看其他 branch 碰了哪些文件。有交集就用 worktree，没有就用 branch。
- 开工前在回复里用一句话说明选了 branch 还是 worktree、为什么。

## 3. 提交粒度：一个完整功能一个提交

- **一个提交 = 一个完整、可独立理解的功能或修复**：实现、对应测试、相关文档放在同一个提交里。
- **不要**拆出过于细碎的提交，比如"改个变量名"、"补个分号"、"修上一个提交的 typo"、"添加测试"单独成提交。
- 后续的小修补、清理，如果明显属于某个**还没推送**的本地提交，就并进那个提交：
  - `but amend -t <提交ID> <改动ID...>`：把指定改动并进指定提交（首选，范围明确）；
  - `but absorb <改动ID>`：自动并进它所属的提交。**必须带改动 ID**：不带参数会处理工作区里所有未提交改动，可能卷入其他 agent 的改动；
  - `but squash <提交ID...> -t <目标提交ID>`：把零碎提交合并进目标提交。
- 真正**不相关**的改动才分开提交；同一个文件里混了不相关的改动，按代码块（hunk ID，来自 `but diff`）分开。
- 提交前先 `but status -f` / `but diff` 看一遍，确认这个提交里只有本功能的改动。
- **已推送、已评审或别人共享的历史**不要改写；要改的话先问用户。

## 4. 提交信息格式

```
<总述：一句话说清这个提交做了什么>

- <核心要点 1>
- <核心要点 2>
- <核心要点 3>

Co-Authored-By: <agent 名称或模型名> <noreply 邮箱>
```

- **总述**：一行，简短明确，说"做了什么"，不超过约 50 个字符（中文约 25 字）。不加句号。用仓库现有提交的语言（看 `git log --oneline -10`），没有惯例就用中文。
- **要点列表**：2–5 条，每条一行，说核心改动和关键原因或决定；不罗列每个文件，不写过程。改动很小、总述已经说清楚时，可以省略列表。
- **署名**：提交里的改动由 agent 编写时，末尾空一行加 `Co-Authored-By`。名称和邮箱：
  - 当前会话的系统说明里给出了署名要求时，以它为准（Claude Code 会给出，例如 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`）；
  - 没有给出时，Claude 用 `Co-Authored-By: Claude <noreply@anthropic.com>`，Codex 用 `Co-Authored-By: Codex <noreply@openai.com>`，能确定模型名的话写上模型名。
  - 纯由用户手写的改动不加。
- **传入方式**：用 `-F -` 从标准输入传多行信息。**不要用多个 `-m`**：以 `- ` 开头的要点行会被当成命令参数，提交会失败。

```bash
printf '%s\n' \
  '新增导出报销压缩包功能' \
  '' \
  '- 按月份打包三张表和发票文件' \
  '- 生成人员汇总表，并校验金额与审计结果一致' \
  '' \
  'Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>' \
| but commit -b feat/export-zip -F - <change-id>...
```

改写已有提交的信息：`reword` 不支持 `-F`，要用 `--message=` 等号形式一次传完整信息，并且**目标必须是提交 ID**（传分支名会变成给分支改名）：

```bash
msg=$(printf '%s\n' '<总述>' '' '- <要点1>' '- <要点2>' '' 'Co-Authored-By: ...')
but reword <提交ID> --message="$msg"
```

## 5. 完成后

用一两句话告诉用户：用了哪个 branch 或 worktree、产生了几个提交（附总述）、有没有没提交的改动、有没有合进目标分支。不要额外 push。
