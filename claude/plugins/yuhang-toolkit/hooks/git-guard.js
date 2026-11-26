#!/usr/bin/env node
// PreToolUse(Bash) hook for the yuhang-git-workflow skill.
//
// Rule: new work in the workspace -> `but` (parallel multi-agent work);
//       base / historical commits -> plain `git`, in a separate git worktree.
//
// For each git call in the command, work out the directory it runs in (cd / pushd / git -C),
// then:
// - dir is a GitButler workspace (HEAD = gitbutler/workspace):
//     any HEAD-writing git command -> deny (use `but`, or a separate git worktree for history)
// - dir is the main checkout of a repo (single-branch GitButler mode or plain repo),
//   or a `but worktree` (~/.gitbutler-worktrees):
//     new-work git commands (commit, new branch, stash) -> remind to use `but`
//     history commands (revert, rebase, reset, cherry-pick, amend, ...) -> silent
// - dir is a plain linked git worktree (history work) -> silent
// - `but` calls:
//     commit/move/pick -s (--switch, not signoff)          -> deny
//     merge while GitButler's base is behind the target    -> deny (run but pull first)
//     merge otherwise                                       -> remind: but pull --check, merge may push
//     commit in an empty repo / with a stale base / without change selectors -> remind
//     any write piped into another command                  -> remind (pipe hides the exit code)
//     commit / reword / squash with a message               -> remind the message format
// Any error -> exit 0 silently, so the hook never blocks work by accident.
"use strict";

const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const SKILL = "yuhang-toolkit:yuhang-git-workflow";
const HISTORY_HOWTO =
  "改基线或历史提交请用原生 git，但要在独立 worktree 里：`git worktree add ../<仓库名>-history main` → 在那里 git revert/rebase/amend → 回主目录 `but pull` → `git worktree remove`。";

const NEW_WORK_HINT = {
  commit: "but commit -b <分支> -F - <改动ID...>",
  "new-branch": "but branch new <分支>（会冲突时用 but worktree new <分支>）",
  stash: "提交到自己的 branch，或 but unapply <分支>",
};

function out(obj) {
  process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "PreToolUse", ...obj } }));
  process.exit(0);
}

function tokenize(s) {
  return (s.match(/"[^"]*"|'[^']*'|\S+/g) || []).map((t) => t.replace(/^["']|["']$/g, ""));
}

function resolveDir(base, p) {
  if (!p) return base;
  if (p === "~" || p.startsWith("~/")) p = path.join(os.homedir(), p.slice(1));
  if (/^\/[a-zA-Z]\//.test(p) && process.platform === "win32") p = p[1] + ":" + p.slice(2); // /d/foo -> d:/foo
  return path.resolve(base, p);
}

// Classify a git call. Returns null for read-only / irrelevant commands.
// kind: "new-work" (has a `but` equivalent) | "history" (writes HEAD, but legit for history work)
//       | "worktree-add"
function classify(sub, args) {
  const has = (...f) => args.some((a) => f.includes(a));
  switch (sub) {
    case "commit":
      return has("--amend", "--fixup", "--squash") ? { kind: "history", key: "commit --amend" } : { kind: "new-work", key: "commit" };
    case "stash":
      return ["list", "show"].includes(args[0]) ? null : { kind: "new-work", key: "stash" };
    case "checkout":
      if (has("-b", "-B", "--orphan")) return { kind: "new-work", key: "new-branch" };
      return args.length && args[0] !== "--" && !args.includes("--") ? { kind: "history", key: "checkout" } : null;
    case "switch":
      return has("-c", "-C", "--create", "--force-create", "--orphan") ? { kind: "new-work", key: "new-branch" } : { kind: "history", key: "switch" };
    case "branch": {
      const ro = ["-a", "-r", "-l", "--list", "-v", "-vv", "--show-current", "--contains", "--no-contains", "--merged", "--no-merged", "--points-at"];
      if (!args.length || args.some((a) => ro.includes(a) || /^--(format|sort|color|column)/.test(a))) return null;
      if (args.some((a) => /^-(d|D|m|M|c|C|f|u)$|^--(delete|move|copy|force|set-upstream-to|unset-upstream)/.test(a))) return null; // managing existing refs
      return { kind: "new-work", key: "new-branch" };
    }
    case "worktree":
      return args[0] === "add" ? { kind: "worktree-add", key: "worktree add" } : null;
    case "rebase":
    case "reset":
    case "revert":
    case "cherry-pick":
    case "merge":
    case "pull":
    case "am":
      return { kind: "history", key: sub };
    default:
      return null;
  }
}

// Walk the command, tracking cd/pushd, and collect git and but calls with their effective dir.
function parse(cmd, cwd) {
  const calls = [];
  let dir = cwd;
  const parts = cmd.split(/(&&|\|\||;|\||\r?\n)/);
  for (let p = 0; p < parts.length; p += 2) {
    const piped = parts[p + 1] === "|"; // output of this segment goes into a pipe
    const t = tokenize(parts[p]);
    let i = 0;
    while (i < t.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(t[i])) i++; // env prefixes
    const prog = t[i] || "";
    if (prog === "cd" || prog === "pushd" || prog === "Set-Location" || prog === "sl") {
      const target = t.slice(i + 1).find((x) => !x.startsWith("-"));
      if (target && target !== "-") dir = resolveDir(dir, target);
      continue;
    }
    if (/(^|[\\/])but(\.exe)?$/.test(prog)) {
      let bdir = dir;
      i++;
      while (i < t.length && t[i].startsWith("-")) {
        if (t[i] === "-C" || t[i] === "--current-dir") bdir = resolveDir(bdir, t[++i]);
        i++;
      }
      if (t[i]) calls.push({ tool: "but", sub: t[i], args: t.slice(i + 1), dir: bdir, piped });
      continue;
    }
    if (!/(^|[\\/])git(\.exe)?$/.test(prog)) continue;
    let gdir = dir;
    i++;
    while (i < t.length && t[i].startsWith("-")) {
      if (t[i] === "-C") gdir = resolveDir(gdir, t[++i]);
      else if (["-c", "--git-dir", "--work-tree", "--namespace"].includes(t[i])) i++;
      i++;
    }
    if (t[i]) calls.push({ tool: "git", sub: t[i], args: t.slice(i + 1), dir: gdir });
  }
  return calls;
}

const repoCache = new Map();
function repoInfo(dir) {
  if (repoCache.has(dir)) return repoCache.get(dir);
  let info = null;
  try {
    const opts = { cwd: dir, encoding: "utf8", timeout: 5000 };
    const r = spawnSync("git", ["rev-parse", "--path-format=absolute", "--git-common-dir", "--git-dir"], opts);
    if (r.status === 0) {
      const [common, gitDir] = r.stdout.trim().split(/\r?\n/);
      // symbolic-ref also works on an unborn branch (fresh repo); empty when HEAD is detached
      const branch = (spawnSync("git", ["symbolic-ref", "--short", "-q", "HEAD"], opts).stdout || "").trim();
      const norm = (p) => path.resolve(p).toLowerCase();
      const butRoot = norm(path.join(os.homedir(), ".gitbutler-worktrees"));
      const git = (...a) => {
        const x = spawnSync("git", a, opts);
        return x.status === 0 ? x.stdout.trim() : "";
      };
      // GitButler's recorded base vs. where the target branch really is
      const targetRef = git("config", "--get", "gitbutler.project.targetref");
      const recordedBase = git("config", "--get", "gitbutler.project.targetcommitid");
      const actualBase = targetRef ? git("rev-parse", "-q", "--verify", targetRef + "^{commit}") : "";
      info = {
        butler: fs.existsSync(path.join(common, "gitbutler")),
        linked: norm(common) !== norm(gitDir),
        butWorktree: norm(dir).startsWith(butRoot),
        branch,
        hasHead: !!git("rev-parse", "-q", "--verify", "HEAD"),
        targetRef,
        staleBase: !!(recordedBase && actualBase && recordedBase !== actualBase),
      };
    }
  } catch (_) {}
  repoCache.set(dir, info);
  return info;
}

// Get the shell script text from tool_input.command, which is a string (Claude Code Bash/PowerShell,
// Codex exec_command) or an argv array (Codex shell tool), possibly wrapped as
// `powershell -Command "<script>"` / `bash -lc "<script>"` / `cmd /c "<script>"`.
function commandText(ti) {
  let c = ti && ti.command;
  if (Array.isArray(c)) {
    const i = c.findIndex((a) => /^(-c|-lc|-Command|-command|\/c|\/C)$/.test(a));
    c = i >= 0 && c[i + 1] !== undefined ? c.slice(i + 1).join(" ") : c.join(" ");
  }
  c = String(c || "");
  const m = c.match(/^\s*\S*?(?:powershell|pwsh|bash|sh|cmd)(?:\.exe)?["']?\s+(?:-NoProfile\s+|-NoLogo\s+|-NonInteractive\s+)*(?:-c|-lc|-Command|\/c)\s+(["'])([\s\S]*)\1\s*$/i);
  return m ? m[2] : c;
}

function main(input) {
  // Matcher in hooks.json selects shell tools; any tool with a command string is checked.
  const cmd = commandText(input.tool_input);
  if (!/\b(git|but)\b/.test(cmd)) return;
  const calls = parse(cmd, input.cwd || process.cwd());

  const denies = [];
  const reminders = [];
  for (const c of calls) {
    if (c.tool !== "git") continue;
    const k = classify(c.sub, c.args);
    if (!k) continue;
    const info = repoInfo(c.dir);
    if (!info) continue;
    const flag = c.args.find((a) => /^(-b|-B|-c|-C|--create|--force-create|--orphan|--amend|--fixup|--squash)$/.test(a));
    const shown = `git ${c.sub}${flag ? " " + flag : ""}`;

    if (k.kind === "worktree-add") {
      if (info.butler) reminders.push("git worktree add 只用于改基线或历史；并行的新工作请用 `but worktree new <分支>`。");
      continue;
    }
    if (info.branch === "gitbutler/workspace") {
      const alt = k.kind === "new-work" ? `新工作请用：${NEW_WORK_HINT[k.key]}。` : "";
      denies.push(`${shown}：当前目录的 HEAD 是 gitbutler/workspace，原生 git 写操作会破坏 GitButler 工作区。${alt}`);
      continue;
    }
    if (info.linked && !info.butWorktree) continue; // plain git worktree = history work
    if (k.kind === "new-work") reminders.push(`${shown} → ${NEW_WORK_HINT[k.key]}`);
  }

  const { butDenies, butNotes } = checkButCalls(calls.filter((c) => c.tool === "but"));

  if (denies.length || butDenies.length) {
    const lines = [...new Set([...denies, ...butDenies])];
    out({
      permissionDecision: "deny",
      permissionDecisionReason:
        `[${SKILL}]\n${lines.join("\n")}` +
        (denies.length ? `\n${HISTORY_HOWTO}\n如果用户明确要求在这里用原生 git，请先向用户确认。` : ""),
    });
  }

  const notes = [];
  if (reminders.length) {
    notes.push(
      "工作区里的新工作请优先用 GitButler（but），便于多 agent 并行；如果是在改基线或历史提交，用 git 没问题，可忽略本条。\n" +
        [...new Set(reminders)].join("\n")
    );
  }
  notes.push(...new Set(butNotes));
  if (notes.length) out({ additionalContext: `[${SKILL}]\n` + notes.map((n) => "- " + n).join("\n") });
}

const BUT_WRITES = new Set([
  "commit", "amend", "squash", "move", "merge", "pull", "reword", "absorb", "discard", "uncommit",
  "split", "pick", "push", "undo", "redo", "resolve", "apply", "unapply", "branch", "worktree", "pr",
]);
// Flags of `but commit` that take a value; everything else positional is a change selector.
const COMMIT_VALUE_FLAGS = new Set(["-m", "--message", "-F", "--file", "-A", "--above", "-B", "--below"]);

function commitSelectors(args) {
  const sel = [];
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (COMMIT_VALUE_FLAGS.has(a)) i++;
    else if (a === "-b" || a === "--branch") {
      if (args[i + 1] !== undefined && !args[i + 1].startsWith("-")) i++; // optional branch name
    } else if (!a.startsWith("-")) sel.push(a);
  }
  return sel;
}

function checkButCalls(butCalls) {
  const butDenies = [];
  const butNotes = [];
  for (const c of butCalls) {
    const { sub, args } = c;
    const readOnly = args.includes("--json") || (sub === "pull" && args.includes("--check"));
    if (c.piped && BUT_WRITES.has(sub) && !readOnly) {
      butNotes.push(
        `不要给 but 的写操作接管道（but ${sub} … | …）：管道的退出码取最后一个命令，but 失败了也看不出来。要过滤输出，就单独再跑一次只读命令。`
      );
    }
    if (["commit", "move", "pick"].includes(sub) && args.some((a) => a === "-s" || a === "--switch")) {
      butDenies.push(`but ${sub} -s：-s 是 --switch，会把其他 branch 全部从工作区卸下，不是 git 的 --signoff。去掉 -s 再执行。`);
    }
    const info = ["commit", "merge"].includes(sub) ? repoInfo(c.dir) : null;
    if (!info) continue;

    if (sub === "merge") {
      if (info.staleBase) {
        butDenies.push(
          `but merge：目标分支 ${info.targetRef} 已经有 GitButler 还没同步的新提交（可能是别的 agent 或用户合并的）。先运行 \`but pull --check\` 和 \`but pull\`，确认没有冲突后再合并。`
        );
      } else {
        butNotes.push("but merge 前要先运行 `but pull --check` 确认目标分支没有新提交；目标分支有远端时，but merge 会直接推送，只在用户要求时才做。");
      }
    }
    if (sub === "commit") {
      if (!info.hasHead) {
        butNotes.push(
          "这是空仓库的第一个提交：不要带 -b；提交前一刻再确认 `git rev-parse -q --verify HEAD` 仍然没有输出（别人可能刚提交过）；提交后用 `git rev-list --parents -n1 HEAD` 和 `git log --oneline --all` 确认没有覆盖别人的提交。"
        );
      } else if (info.staleBase) {
        butNotes.push(
          `目标分支 ${info.targetRef} 已经有 GitButler 还没同步的新提交，先运行 \`but pull\` 把工作区变基到新基线，再提交。`
        );
      }
      if (!commitSelectors(args).length && !args.includes("--empty")) {
        butNotes.push("but commit 没有指定改动 ID 或路径，会把工作区里所有未提交改动（包括其他 agent 的）都提交进去。请写明只属于本任务的改动。");
      }
    }
    if (["commit", "reword", "squash"].includes(sub) && args.some((x) => /^(-m|--message|-F|--file)(=|$)/.test(x))) {
      butNotes.push(
        "提交规范自检：一个完整功能一个提交，不提交别的 agent 的改动；信息为「一行总述 + 空行 + 2–5 条 '- ' 要点 + 空行 + Co-Authored-By 署名（agent 编写时）」。" +
          "多行信息用 `-F -`（commit/squash）或 `--message=\"$msg\"`（reword，目标须为提交 ID），不要用多个 -m。"
      );
    }
  }
  return { butDenies, butNotes };
}

let data = "";
process.stdin.setEncoding("utf8");
process.stdin.on("data", (c) => (data += c));
process.stdin.on("end", () => {
  try {
    main(JSON.parse(data || "{}"));
  } catch (_) {
    /* never block on hook errors */
  }
  process.exit(0);
});
