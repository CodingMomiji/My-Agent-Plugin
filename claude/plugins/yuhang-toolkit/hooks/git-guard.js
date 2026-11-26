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
// - `but commit / reword / squash` with a message -> remind the message format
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
  for (const seg of cmd.split(/&&|\|\||;|\||\r?\n/)) {
    const t = tokenize(seg);
    let i = 0;
    while (i < t.length && /^[A-Za-z_][A-Za-z0-9_]*=/.test(t[i])) i++; // env prefixes
    const prog = t[i] || "";
    if (prog === "cd" || prog === "pushd" || prog === "Set-Location" || prog === "sl") {
      const target = t.slice(i + 1).find((x) => !x.startsWith("-"));
      if (target && target !== "-") dir = resolveDir(dir, target);
      continue;
    }
    if (/(^|[\\/])but(\.exe)?$/.test(prog)) {
      calls.push({ tool: "but", sub: t[i + 1], args: t.slice(i + 2), dir });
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
      info = {
        butler: fs.existsSync(path.join(common, "gitbutler")),
        linked: norm(common) !== norm(gitDir),
        butWorktree: norm(dir).startsWith(butRoot),
        branch,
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

  if (denies.length) {
    out({
      permissionDecision: "deny",
      permissionDecisionReason: `[${SKILL}]\n${[...new Set(denies)].join("\n")}\n${HISTORY_HOWTO}\n如果用户明确要求在这里用原生 git，请先向用户确认。`,
    });
  }
  if (reminders.length) {
    out({
      additionalContext:
        `[${SKILL}] 工作区里的新工作请优先用 GitButler（but），便于多 agent 并行；如果是在改基线或历史提交，用 git 没问题，可忽略本提示。\n` +
        [...new Set(reminders)].join("\n"),
    });
  }

  const butMsg = calls.some(
    (c) => c.tool === "but" && ["commit", "reword", "squash"].includes(c.sub) && c.args.some((x) => /^(-m|--message|-F|--file)(=|$)/.test(x))
  );
  if (butMsg) {
    out({
      additionalContext:
        `[${SKILL}] 提交规范自检：一个完整功能一个提交，不提交别的 agent 的改动；信息为「一行总述 + 空行 + 2–5 条 '- ' 要点 + 空行 + Co-Authored-By 署名（agent 编写时）」。` +
        "多行信息用 `-F -`（commit/squash）或 `--message=\"$msg\"`（reword，目标须为提交 ID），不要用多个 -m。",
    });
  }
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
