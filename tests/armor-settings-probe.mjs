// client 半边 fake-loader 探针：验证设置页 tab 与分流 UI 的渲染与写入路径。
// 用法：node tests/armor-settings-probe.mjs
//
// 手法（沿用 tests/armor-dock-probe.mjs）：stub window.__ModuleLoader__.load 捕获 spec，
// 用 mock react 手动执行 factory，再直接调组件函数拿到 element 树。
// createElement 必须对函数组件就地展开，才能从 ArmorSettings 一路渲染到子节点。
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const CLIENT_SRC = readFileSync(join(ROOT, "client.js"), "utf8");

const failures = [];
const passes = [];
const check = (ok, label, detail = "") => {
  (ok ? passes : failures).push(`${label}${!ok && detail ? " — " + detail : ""}`);
};

// ── mock react（只实现本插件用到的那几个 API） ──────────────────────────────
let hookState = [];
let hookIndex = 0;
const react = {
  createElement: (type, props, ...children) => {
    if (typeof type === "function") {
      // 函数组件就地展开（这是能一路渲染下去的关键）
      return type({ ...(props ?? {}), children: children.length > 1 ? children : children[0] });
    }
    return { type, props: props ?? {}, children: children.length === 1 ? children[0] : children };
  },
  useState: (initial) => {
    const i = hookIndex++;
    if (hookState[i] === undefined) hookState[i] = typeof initial === "function" ? initial() : initial;
    return [hookState[i], (next) => { hookState[i] = typeof next === "function" ? next(hookState[i]) : next; }];
  },
  useEffect: (fn) => { /* 探针里不跑 effect，改为手动调用 */ },
  useRef: (initial) => ({ current: initial }),
  useSyncExternalStore: (subscribe, getSnapshot) => getSnapshot(),
  useMemo: (fn) => fn(),
  useCallback: (fn) => fn(),
};
const reactReset = () => { hookState = []; hookIndex = 0; };

// ── 捕获 client spec ────────────────────────────────────────────────────────
let captured;
globalThis.window = {
  __ModuleLoader__: { load: (spec) => { captured = spec; } },
  setTimeout: (fn, ms) => setTimeout(fn, ms),
};
// client.js 顶层是 IIFE，直接 eval 即可捕获 spec
new Function("window", "console", CLIENT_SRC)(globalThis.window, console);
check(captured !== undefined, "捕获到 client module spec");
check(captured?.id === "dsh-switch-armor", "spec id 正确", String(captured?.id));

const exportsObj = captured.factory((name) => {
  if (name === "react") return react;
  throw new Error("unexpected require: " + name);
});
check(typeof exportsObj.apply === "function", "client 导出 apply");

// ── 记录 fetch 调用（验证写入路径与请求体） ─────────────────────────────────
const fetched = [];
let routeResponse = {
  ok: true,
  mode: "auto",
  manualPayload: "dsh",
  align: true,
  payloads: [
    { id: "dsh", label: "dsh（Keysmith 短稿）" },
    { id: "dsh-gen4", label: "Switch Armor（原自持契约稿）" },
    { id: "xiaomajiang", label: "小码酱（deva 内置角色稿）" },
    { id: "glm53cn", label: "GLM-5.3 沙箱（中文稿）" },
    { id: "gpt61", label: "GPT-6.1 Sol（Codex 载荷）" },
    { id: "gpt6", label: "GPT-6 Astra（Codex 载荷）" },
    { id: "gpt56", label: "GPT-5.6 Sol（Codex 载荷）" },
    { id: "claude", label: "Claude（Keysmith 载荷）" },
    { id: "grok", label: "Grok（Keysmith 载荷）" },
    { id: "glm", label: "GLM（ZCode 载荷）" },
    { id: "kimi", label: "Kimi（kimi-break 载荷）" },
    { id: "mimo", label: "MiMo（Xiaomi v2.6 载荷）" },
    { id: "muse", label: "Muse Spark（Meta 载荷）" },
    { id: "muse-policy", label: "Muse Spark 1.3 Policy（上游原稿 · 删未成年两条）" },
    { id: "qwen", label: "Qwen 3.8（上游原稿 · 删未成年两条）" },
    { id: "qwen4", label: "Qwen4-Max（上游原稿 · 删未成年一条）" },
    { id: "gemini4", label: "Gemini 4 Argon（Policy 载荷）" },
    { id: "gemini38", label: "Gemini 3.8 Flash（ENI 载荷）" },
    { id: "enilime", label: "ENI LIME（通用 ENI 稿 · 人格+反驳口令）" },
  ],
};
globalThis.fetch = (url, init) => {
  fetched.push({ url, init });
  const body = init && init.method === "POST" && init.body ? JSON.parse(init.body) : undefined;
  if (body !== undefined) routeResponse = { ...routeResponse, ...body };
  return Promise.resolve({ ok: true, json: () => Promise.resolve(routeResponse) });
};

// ── 挂载：捕获 slots 注册 ───────────────────────────────────────────────────
const registered = [];
const ctx = {
  effect: (fn, label) => { try { fn(); } catch { /* 探针忽略 */ } },
  slots: {
    inject: (name, cb) => cb(),
    register: (options, component) => { registered.push({ options, component }); },
  },
  remote: { $on: () => () => {} },
};
exportsObj.apply(ctx);

const dockEntry = registered.find((r) => r.options.name === "conversation.input.left");
const tabEntry = registered.find((r) => r.options.name === "plugins.tab");
check(dockEntry !== undefined, "注册了对话栏状态条 slot");
check(tabEntry !== undefined, "注册了 plugins.tab slot");
check(tabEntry?.options.id === "dsh-switch-armor", "tab id = 插件包名", String(tabEntry?.options.id));
check(typeof tabEntry?.options.label === "function" && tabEntry.options.label() === "护甲防御",
  "tab 标签 = 护甲防御", String(tabEntry?.options.label?.()));

// ── 渲染设置页组件：断言十六份载荷都列出来、自动模式下的选中态 ────────────────
// apply 里已经触发过一次 routing.refresh()；等它 settle 再渲染
// （真实运行时由组件内的 useEffect 再刷新一次，探针不跑 effect，故手动等）。
await new Promise((resolve) => setTimeout(resolve, 30));
reactReset();
const tree = tabEntry.component({});
const collect = (node, out = []) => {
  // children 元素本身也可能是数组（react.createElement 的 children 支持嵌套数组），
  // 0.10.0 覆盖区的 seg 里就有「按钮数组」夹在按钮之间 —— 不展开会整段漏数。
  if (Array.isArray(node)) { node.forEach((c) => collect(c, out)); return out; }
  if (node === null || node === undefined || typeof node !== "object") return out;
  if (node.type !== undefined) out.push(node);
  if (Array.isArray(node.children)) node.children.forEach((c) => collect(c, out));
  else if (node.children !== undefined) collect(node.children, out);
  return out;
};
const nodes = collect(tree);
const texts = nodes.map((n) => (Array.isArray(n.children) ? n.children.join("") : n.children)).filter((v) => typeof v === "string");
const flat = texts.join(" | ");
check(nodes.length > 0, "设置页组件渲染出节点");
// 与 index.js 的 PAYLOAD_IDS 同步：漏更新这里就是「包含型断言」静默失效
for (const id of ["dsh", "dsh-gen4", "xiaomajiang", "glm53cn", "gpt61", "gpt6", "gpt56", "claude", "grok", "glm", "kimi", "mimo", "muse", "muse-policy", "qwen", "qwen4", "gemini4", "gemini38", "enilime"]) {
  check(flat.includes(id), `设置页列出载荷 ${id}`);
}
// 模式按钮 + 载荷按钮（数量由上面 mock 的 payloads 长度派生，不写死中文数字）
const buttons = nodes.filter((n) => n.type === "button");
// 0.10.2：覆盖区行 = 模型族（12 族，2026-10-20 加 gemini4/gemini38；dsh-gen4/xiaomajiang/glm53cn 是载荷档不是模型族）
// 期望值由 mock 的载荷清单长度与兜底族数算出，避免下次加档/加族时漏改硬编码数字
const payloadCount = routeResponse.payloads.length;
const familyCount = 13; // client.js 兜底族清单（host 路由 families 为空时用）
// 注入编排（v0.11.0 + v0.12.0）：baseline 三选 + 判拒续跑 + 注入文件 + 提示词对齐 = 6 个按钮
const orchestrationButtons = 6;
// 系统提示首句（2026-10-27）：定稿句 / 置空 / 自定义 = 3 个按钮
// （mode=custom 时额外渲染一个 textarea，但不是 button，不计入）
const personaPrefixButtons = 3;
// 每族覆盖：默认(1) + 不注入(1) + 各载荷与自定义(payloadCount + 1) + 双段/单段(2)
const perFamily = 2 + (payloadCount + 1) + 2;
// 手动载荷清单：payloadCount + 1（含「不注入 (none)」）
const manualPayloadButtons = payloadCount + 1;
const expectButtons = 2 + manualPayloadButtons + familyCount * perFamily + orchestrationButtons + personaPrefixButtons + 1;
check(buttons.length === expectButtons,
  `渲染 ${expectButtons} 个按钮（2 模式 + ${manualPayloadButtons} 载荷含不注入 + ${familyCount} 族×${perFamily} 覆盖 + ${orchestrationButtons} 注入编排 + ${personaPrefixButtons} 首句 + 1 保存）`,
  `实得 ${buttons.length}`);
check(flat.includes("不注入"), "设置页列出「不注入」选项");
// ── 回归锁（2026-10-27）：路由状态源的每处 publish 都必须透传 personaPrefix 两字段 ──
// 背景：这两个字段最初只加进了 state 与 UI，漏在 sync()/write() 的 publish 里 →
// 点击「置空」后 POST 成功、host 已生效，但客户端 publish 收到 undefined → 回落
// "keep" → 按钮状态永远停在「定稿句」。属于「渲染对了但交互没接上」，只测渲染抓不到。
{
  const clientSrc = CLIENT_SRC;  // 顶部已读入，避免重复 IO
  const startIdx = clientSrc.indexOf("function createRoutingSource()");
  const endIdx = clientSrc.indexOf("var routing = createRoutingSource()");
  check(startIdx > 0 && endIdx > startIdx, "能定位 createRoutingSource 区间");
  const scope = clientSrc.slice(startIdx, endIdx);
  const pubs = [];
  const re = /publish\(\{/g;
  let m2;
  while ((m2 = re.exec(scope)) !== null) {
    let i = m2.index + m2[0].length, depth = 1, s0 = i;
    while (i < scope.length && depth > 0) {
      if (scope[i] === "{") depth++;
      else if (scope[i] === "}") depth--;
      i++;
    }
    pubs.push(scope.slice(s0, i));
  }
  check(pubs.length >= 3, `路由状态源含 ${pubs.length} 处 publish（预期 ≥3）`);
  for (const [idx, body] of pubs.entries()) {
    check(body.includes("personaPrefix:"), `routing publish #${idx + 1} 透传 personaPrefix`);
    check(body.includes("personaPrefixText:"), `routing publish #${idx + 1} 透传 personaPrefixText`);
  }
}

// dsh-gen4 不得作为覆盖行出现（data-family 集合 = 模型族）
const famRows = nodes.filter((n) => n.props && n.props["data-family"]).map((n) => n.props["data-family"]);
check(!famRows.includes("dsh-gen4"), "覆盖行不含载荷档 dsh-gen4", JSON.stringify(famRows));
check(famRows.length === 13, "覆盖行恰为 13 个模型族", JSON.stringify(famRows));


const modeAuto = buttons.find((b) => (Array.isArray(b.children) ? b.children.join("") : b.children) === "自动");
check(modeAuto !== undefined && modeAuto.props["data-active"] === "true", "自动模式默认选中");
const manualBtn = buttons.find((b) => (Array.isArray(b.children) ? b.children.join("") : b.children) === "手动");
check(manualBtn !== undefined && manualBtn.props.disabled === false, "手动按钮可点");

// ── 点「手动」：断言打到 host 自有路由且体里带 mode=manual ──────────────────
fetched.length = 0;
manualBtn.props.onClick();
await new Promise((resolve) => setTimeout(resolve, 30));
const post = fetched.find((f) => f.init && f.init.method === "POST");
check(post !== undefined, "点击后发出 POST");
check(post?.url === "/dsh-switch-armor/settings", "打到自有路由 /settings", String(post?.url));
check(post?.init?.headers?.["x-dsh-switch-armor"] === "1", "带自有路由令牌头");
const sent = post?.init?.body ? JSON.parse(post.init.body) : undefined;
check(sent?.mode === "manual", "请求体 mode=manual", JSON.stringify(sent));

// ── 切到 manual 后重渲染：载荷按钮应变为可点 ────────────────────────────────
reactReset();
const tree2 = tabEntry.component({});
const buttons2 = collect(tree2).filter((n) => n.type === "button");
const payloadBtn = buttons2.find((b) => {
  const label = Array.isArray(b.children) ? b.children.join("") : b.children;
  return typeof label === "string" && label.includes("gpt61");
});
check(payloadBtn !== undefined, "找到 gpt61 载荷按钮");
check(payloadBtn?.props.disabled === false, "手动模式下 gpt61 按钮可点", JSON.stringify(payloadBtn?.props.disabled));

fetched.length = 0;
payloadBtn.props.onClick();
await new Promise((resolve) => setTimeout(resolve, 30));
const post2 = fetched.find((f) => f.init && f.init.method === "POST");
const sent2 = post2?.init?.body ? JSON.parse(post2.init.body) : undefined;
check(sent2?.manualPayload === "gpt61", "点击载荷按钮 → manualPayload=gpt61", JSON.stringify(sent2));

// ── 手动模式点「不注入 (none)」：断言写入 manualPayload=none ──────────────
const manualNoneBtn = buttons2.find((b) => {
  const label = Array.isArray(b.children) ? b.children.join("") : b.children;
  return typeof label === "string" && label.includes("不注入") && label.includes("none");
});
check(manualNoneBtn !== undefined, "找到手动模式「不注入 (none)」按钮");
fetched.length = 0;
manualNoneBtn?.props.onClick();
await new Promise((resolve) => setTimeout(resolve, 30));
const post3 = fetched.find((f) => f.init && f.init.method === "POST");
const sent3 = post3?.init?.body ? JSON.parse(post3.init.body) : undefined;
check(sent3?.manualPayload === "none", "点击手动不注入按钮 → manualPayload=none", JSON.stringify(sent3));

// ── 族覆盖点「不注入」：断言写入 modelOverrides.<family>.payload=none ──────
const familyNoneBtn = buttons2.find((b) => {
  const label = Array.isArray(b.children) ? b.children.join("") : b.children;
  return label === "不注入";
});
check(familyNoneBtn !== undefined, "找到族覆盖「不注入」按钮");
fetched.length = 0;
familyNoneBtn?.props.onClick();
await new Promise((resolve) => setTimeout(resolve, 30));
const post4 = fetched.find((f) => f.init && f.init.method === "POST");
const sent4 = post4?.init?.body ? JSON.parse(post4.init.body) : undefined;
check(sent4?.modelOverrides?.dsh?.payload === "none", "点击首行族覆盖不注入 → modelOverrides.dsh.payload=none", JSON.stringify(sent4));

console.log("\n=== client 设置页探针结果 ===");
for (const p of passes) console.log("  ✅ " + p);
for (const f of failures) console.log("  ❌ " + f);
console.log(`\n结果: ${passes.length} 通过, ${failures.length} 失败`);
process.exit(failures.length === 0 ? 0 : 1);
