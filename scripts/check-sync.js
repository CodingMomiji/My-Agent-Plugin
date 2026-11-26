#!/usr/bin/env node
// 检查 claude/ 和 codex/ 两个版本是否同步：
// - 同名插件的版本号一致
// - 共享文件（skills/ 下全部文件、hooks/*.js）内容一致
// 用法：node scripts/check-sync.js
"use strict";

const fs = require("fs");
const path = require("path");

const root = path.resolve(__dirname, "..");
const C = path.join(root, "claude", "plugins");
const X = path.join(root, "codex", "plugins");
let problems = 0;
const fail = (msg) => (problems++, console.log("✘ " + msg));

function files(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p, base) : [path.relative(base, p).split(path.sep).join("/")];
  });
}
const read = (p) => fs.readFileSync(p, "utf8").replace(/\r\n/g, "\n");
const version = (p) => (fs.existsSync(p) ? JSON.parse(fs.readFileSync(p, "utf8")).version : undefined);

const plugins = new Set([...fs.readdirSync(C), ...(fs.existsSync(X) ? fs.readdirSync(X) : [])]);
for (const name of plugins) {
  const c = path.join(C, name);
  const x = path.join(X, name);
  if (!fs.existsSync(c)) { fail(`${name}: 只有 codex 版`); continue; }
  if (!fs.existsSync(x)) { fail(`${name}: 只有 claude 版`); continue; }

  const vc = version(path.join(c, ".claude-plugin", "plugin.json"));
  const vx = version(path.join(x, ".codex-plugin", "plugin.json"));
  if (vc !== vx) fail(`${name}: 版本号不一致（claude ${vc} / codex ${vx}）`);

  const shared = (dir) => files(dir).filter((f) => f.startsWith("skills/") || /^hooks\/.*\.js$/.test(f));
  const fc = new Set(shared(c));
  const fx = new Set(shared(x));
  for (const f of new Set([...fc, ...fx])) {
    if (!fc.has(f)) fail(`${name}/${f}: 只在 codex 版里有`);
    else if (!fx.has(f)) fail(`${name}/${f}: 只在 claude 版里有`);
    else if (read(path.join(c, f)) !== read(path.join(x, f))) fail(`${name}/${f}: 两边内容不同`);
  }
  if (!problems) console.log(`✔ ${name} ${vc}: ${fc.size} 个共享文件一致`);
}
process.exit(problems ? 1 : 0);
