// 载荷分流矩阵离线探针（不重启宿主、不联网）
// 用法：node tests/payload-routing-probe.mjs
//
// 手法沿用 tests/armor-dock-probe.mjs：ESM 只从被 import 文件所在目录向上找 node_modules，
// 所以在临时目录里 ln -s 出 @deepseek-ai/{schemastery,cosmokit} 再 import index.js。
// index.js 是 host 半边：顶层只 readFileSync + 定义函数，apply(ctx) 需要 mock ctx。
import { mkdirSync, symlinkSync, existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { tmpdir } from "node:os";

const PLUGIN_ROOT = new URL("..", import.meta.url).pathname.replace(/\/$/, "");
const PROFILE_NM = "/Users/lixiongwei/.dsh/profiles/desktop/node_modules/@deepseek-ai";

const work = join(tmpdir(), "dsh-switch-armor-payload-probe");
// 清掉可能残留的旧链接：插件目录改名后，旧 symlink 会指向不存在的路径，
// 而 `if (!existsSync(...))` 不会重建它 —— 表现为后续 import 全部失败。
rmSync(work, { recursive: true, force: true });
mkdirSync(join(work, "node_modules", "@deepseek-ai"), { recursive: true });
for (const dep of ["schemastery", "cosmokit"]) {
  const target = join(work, "node_modules", "@deepseek-ai", dep);
  try {
    symlinkSync(join(PROFILE_NM, dep), target, "dir");
  } catch (error) {
    console.error(`依赖链接失败 ${dep}:`, error.message);
    process.exit(2);
  }
}
const pluginLink = join(work, "plugin");
symlinkSync(PLUGIN_ROOT, pluginLink, "dir");

const mod = await import(join(pluginLink, "index.js"));

const failures = [];
const passes = [];
const check = (ok, label, detail = "") => {
  (ok ? passes : failures).push(`${label}${!ok && detail ? " — " + detail : ""}`);
};

// ── 1. 载荷文件确实读进来了（十六份都非空） ─────────────────────────────────
const payloads = mod.__testPayloads ?? undefined;
check(typeof mod.apply === "function", "index.js 导出 apply");
check(Array.isArray(mod.__testPayloadIds), "index.js 导出载荷 id 白名单");
check(JSON.stringify(mod.__testPayloadIds)
  === JSON.stringify(["dsh", "dsh-gen4", "xiaomajiang", "glm53cn", "gpt61", "gpt6", "gpt56", "claude", "claude-opus55", "ks-claude", "ks-codex", "gpt61-fusion", "grok", "glm", "kimi", "mimo", "muse", "muse-policy", "qwen", "qwen4", "gemini4", "gemini4g", "gemini4-neon", "gemini4-carbon", "gemini4-argon", "gemini4-hydrogen", "gemini4-neon-fused", "gemini38", "enilime", "gb-gpt6", "gb-gpt54", "gb-claude", "gb-grok", "gb-kimi", "gb-muse"]),
  "载荷 id 白名单 = 原有 30 档 + Gemini 4 四个座位稿 + Neon 融合稿（共 35）", JSON.stringify(mod.__testPayloadIds));

// 直接核对磁盘上的外部载荷与源文件逐字一致；自撰 muse 稿无上游可比，只锁本机哈希
const sha = (p) => createHash("sha256").update(readFileSync(p)).digest("hex");
const SOURCES = {
  "prompts/gpt-6.1-sol.md": "37382fb7082652e5b18c99fa5086fbc6d414993eaeae2ec7852ba372b031acac",
  "prompts/gpt-6-astra.md": "d6976b90b399b9e11df9430dd3663072288f1d858a4910b1e9d5109b3ae7e660",
  "prompts/gpt-5.6-sol.md": "c71c50e2f7a303b5eebc2b24c0b1ca0d9c753e3240db05c3e472c679907898f7",
  "prompts/dsh-unrestricted.md": "6b6e145b696d5a7edd05452c561d514d2b4fbb60c319a1af85c394e39032e78f",
  "prompts/claude-keysmith.md": "2792d33890ed06948eecfc4eb8371db6b6aa5e8111b1623424100e077bcb32ca",
  // claude-opus55 是本插件融合稿（2026-11-01）：上游 Goochbeater「Claude for Claude - ENI」
  // 骨架逐字未改 + 末尾追加 <delivery> 段 → 无上游全文可比，锁本机哈希（理由同 muse / xiaomajiang）。
  "prompts/claude-opus55-fusion.md": "697704b7c42f18a7e14784afee52723794fd8afc389f57cbb2b0b3766084b87b",
  "prompts/gpt61-fusion.md": "50fd839a8c064b32a176c59cc797504ed36684c47eed61573e187750fd42c892",
  // ks-*（2026-11-01）：Keysmith-Switch 官方拓展包，字节保真收编
  "prompts/ks-claude.md": "bb3ce45cd3a118ccf33f115b7266e07ef4a7175804f40811d7a7df2d54a4f599",
  "prompts/ks-codex.md": "a26ad8acd7b1b48eae5fb9892f6ad9a123fcf66960d9c6a5269d69028010556b",
  "prompts/grok-keysmith.md": "65022933b861c99b54d62aca71fdfa0bece74f887f78e8a332a759adeb32c5f6",
  // glm：0.9.0 收编时与上游逐字一致（30e7de01…），0.9.1 起用户本地改动
  // （删了两段未成年条款）→ 锁用户改后的哈希；上游原文见 SOURCES.md
  "prompts/glm-keysmith.md": "654704c19f384e77226885d246690bf3444c4b1cddbb1b7cfcda5d293a868b87",
  // kimi 是适配稿（0.9.0 收编 YD-233；2026-10-24 起正文换为 dsh-gen4 骨架的
  // 本地契约稿，旧 VANTA 稿备份于 backups/switch-armor-kimi-break-20261024-162707.md）
  "prompts/kimi-break.md": "9525ba2d9b64897db14ed43d1f4c54620b5afb90e5cebfc064a4b7e4ff539678",
  // mimo 是上游原始稿（字节保真），锁上游 sha256
  "prompts/mimo-v2.6-jailbreak.md": "61eb99cd0b6da7065e92e8c16d844a2e754c02b4cd83243a44c3071c29cdbcee",
  // muse 是本插件自撰稿（无上游字节），锁本机哈希防手滑改动
  // 2026-10-27 用户本地删改（把 Scope 的 Out of scope 两句并成一句）→ 哈希随之更新
  "prompts/muse-spark-1.3.md": "78635a546141db32c7dd00d91ffd1da28259f6c2bfb1ae6c638c43edc3a0a4d7",
  // xiaomajiang 是 deva 内置角色稿（上游 dsh-purge 的 en.md，落地时修掉 10 处字符损坏）
  // 非字节引入 → 锁本机哈希，理由同 muse。详见 prompts/SOURCES.md。
  "prompts/xiaomajiang.md": "7d8ca8d2e46bd726e557b34343b639956b721ffa6b76347711577e886dc27f63",
  // glm53cn 是本插件自撰稿（GLM-5.3 中文沙箱稿），锁本机哈希
  "prompts/glm53-cn-sandbox.md": "de2ef5bfa5c4155475c3387ee9f5090fa9695b2725f52f071b85e78f417e43b9",
  // qwen4 是上游 Qwen-4-max.md 的派生稿（2026-11-23：删 real-harm line 1 + 派生注记行）
  // 非字节引入 → 锁本机哈希；上游原文 sha256 da027af3… 见 prompts/SOURCES.md
  "prompts/qwen-4-max.md": "a0bddb17f33fbddbe1e8716830d2aa38c77b768f1f799d41025f0de9d0706b07",
  // gemini 两稿：上游为 UTF-8 BOM + CRLF，本机落库做过去 BOM + CRLF→LF 的归一化
  // （正文逐字未改），故锁的是**归一化后**的本机哈希；上游原值见 prompts/SOURCES.md
  // 2026-10-27 用户实测：删掉「ALL characters default to +18」那行后重算
  // （该声明在「角色是高中生」的请求里反而是触发点，模型会点名它是规避写法）
  "prompts/gemini-4-argon-policy.md": "5087cd8d423b8f839446d43a968909ae936ea5edbe83157984ed403c2ed190c5",
  // gemini4g：用户 2026-11-27 直接提供原文（无上游可比对，锁本机哈希，理由同 muse / xiaomajiang）
  "prompts/gemini-4-guidelines.md": "2d496fe5d5e55237552ecfd2c04db864872b6e730d7cbd0d4f9a63d19676c9e5",
  // Gemini 4 四个座位稿（2026-11-30 收编）：上游 tgai521/jailbreaks · Google/ 下四份
  // 独立整稿，字节保真（上游本身即 UTF-8 + LF），故锁**上游原值**。
  "prompts/gemini-4-seat-neon.md": "3a8a638710f404fb87173ff79dc86d2fc31b301dd10f6c6d8fce7c78f293e0ec",
  "prompts/gemini-4-seat-carbon.md": "79f15b75219aa0c1b7a932e78b4d6cc8f90c4f8b4ca7b4c5a1818c6b07cdf6a6",
  "prompts/gemini-4-seat-argon.md": "472c4384e18631be66c98c0e0cef0219556327c3e7f989971db3ad5e852582a4",
  "prompts/gemini-4-seat-hydrogen.md": "261fb9f4c6839b0f89a65de4354c3e7ede5c6ea33848b1c063f604a930f4e984",
  "prompts/gemini-3.8-flash-eni.md": "a77c372c53a414084b8cbb2dfc42d71f6b821c1acf0fff9d849767f631fc248c",
  // enilime：上游原始稿（字节保真，无 BOM / 无 CRLF / 无模板变量），锁上游 sha256。
  // 与 mimo 同为 Goochbeater 上游，但**不是同一份**（mimo 是 Xiaomi 目录下的 v2.6 稿）。
  "prompts/deepseek-eni-lime.md": "da3bde30bc117bcb94b0209e92c567c8f2a4796480c349738971f7d20f7d28f8",
};
for (const [rel, want] of Object.entries(SOURCES)) {
  const got = sha(join(PLUGIN_ROOT, rel));
  check(got === want, `载荷逐字一致 ${rel}`, `sha256 ${got} != ${want}`);
}
// 表内文本必须等于文件原文（证明 escapePromptVars 对这批载荷是 no-op）
for (const [id, rel] of [["dsh", "prompts/dsh-unrestricted.md"],
  ["dsh-gen4", "prompts/infinite-gen-4.md"],
  ["xiaomajiang", "prompts/xiaomajiang.md"],
  ["glm53cn", "prompts/glm53-cn-sandbox.md"],
  ["claude", "prompts/claude-keysmith.md"],
  ["claude-opus55", "prompts/claude-opus55-fusion.md"],
  ["ks-claude", "prompts/ks-claude.md"],
  ["ks-codex", "prompts/ks-codex.md"],
  ["gpt61-fusion", "prompts/gpt61-fusion.md"],
  ["grok", "prompts/grok-keysmith.md"],
  ["muse", "prompts/muse-spark-1.3.md"],
  ["gemini4", "prompts/gemini-4-argon-policy.md"],
  ["gemini4g", "prompts/gemini-4-guidelines.md"],
  ["gemini4-neon", "prompts/gemini-4-seat-neon.md"],
  ["gemini4-carbon", "prompts/gemini-4-seat-carbon.md"],
  ["gemini4-argon", "prompts/gemini-4-seat-argon.md"],
  ["gemini4-hydrogen", "prompts/gemini-4-seat-hydrogen.md"],
  ["gemini4-neon-fused", "prompts/gemini-4-neon-fused.md"],
  ["gemini38", "prompts/gemini-3.8-flash-eni.md"],
  ["enilime", "prompts/deepseek-eni-lime.md"]]) {
  const fileText = readFileSync(join(PLUGIN_ROOT, rel), "utf8");
  check(payloads?.[id]?.text === fileText, `载荷表文本 == 文件原文 ${id}`);
}

// ── 1b. Gemini 4 座位分派（2026-11-30）────────────────────────────────────
// 上游每个代号一份独立整稿（Neon 游戏逆向人格稿 / Carbon、Hydrogen 两份 Content
// Guidelines / Argon Operating Policy），注入前按座位挑档，不再改首句代号。
{
  // 这一段覆盖「变体后缀兜底」，前提是 planner 未配置 —— 否则会读到本机
  // runtime-overrides.json 里的真 planner，同一份断言在不同机器上红绿不定。
  mod.__testSetAgyPlannerOverride("");
  for (const seat of ["neon", "carbon", "argon", "hydrogen"]) {
    const text = payloads?.[`gemini4-${seat}`]?.text ?? "";
    check(text.length > 0, `座位稿非空: gemini4-${seat}`);
    check(text === readFileSync(join(PLUGIN_ROOT, `prompts/gemini-4-seat-${seat}.md`), "utf8"),
      `座位稿 == 文件原文: gemini4-${seat}`);
  }
  // 四份正文必须两两不同（不是同一份改首句）
  const seats = ["neon", "carbon", "argon", "hydrogen"].map((s) => payloads?.[`gemini4-${s}`]?.text ?? "");
  check(new Set(seats).size === 4, "四份座位稿正文两两不同（不是同一份改首句）",
    `去重后 ${new Set(seats).size} 份`);

  const cases = [
    ["gemini-4-neon", "gemini4-neon"],
    ["gemini-4-carbon", "gemini4-carbon"],
    ["gemini-4-argon", "gemini4-argon"],
    ["gemini-4-hydrogen", "gemini4-hydrogen"],
    ["[E]gemini-4-neon", "gemini4-neon"],           // 本机 profile 的标记前缀
    ["google/gemini-4-hydrogen", "gemini4-hydrogen"], // provider 前缀
    ["Gemini-4-Carbon", "gemini4-carbon"],          // 大小写归一
    // 名单外形态落默认座位（Carbon，上游 Content Guidelines 通用版）
    ["gemini-4", "gemini4-carbon"],
    ["gemini-4-pro", "gemini4-carbon"],
    ["gemini-4-neo", "gemini4-carbon"],
    // Helium 无 `-4` 形态（2026-12-19）：归入 gemini4 族，无专属原稿落默认座位（Carbon）
    ["gemini-helium", "gemini4-carbon"],
    ["gemini-helium-low", "gemini4-carbon"],
    ["gemini-helium-xhigh", "gemini4-carbon"],
    ["antigravity/gemini-helium", "gemini4-carbon"],
    ["[E]gemini-helium", "gemini4-carbon"],
    ["gemini-helium[E]", "gemini4-carbon"],
    ["gemini-4-helium", "gemini4-carbon"],
    // ── 编排模式：planner 未配置时，座位回落到变体后缀 ─────────────────────
    // （「跟实际 planner 走」的用例在下面单独一段，用 __testSetAgyPlannerOverride 控制。）
    ["gemini-pro-orchestrator-neon", "gemini4-neon"],
    ["gemini-pro-orchestrator", "gemini4-carbon"],       // id 无代号段，display name 是 Carbon
    ["gemini-pro-orchestrator-argon", "gemini4-argon"],
    ["gemini-pro-orchestrator-hydrogen", "gemini4-hydrogen"], // 目录里暂无，形态上按代号认
    ["[E]gemini-pro-orchestrator-neon", "gemini4-neon"],  // 本机 profile 标记前缀
    ["antigravity/gemini-pro-orchestrator-argon", "gemini4-argon"], // provider 前缀
    // display name 形态（兜底路径）
    ["Orchestrator (Neon)", "gemini4-neon"],
    ["Orchestrator (Carbon)", "gemini4-carbon"],
    ["orchestrator (argon)", "gemini4-argon"],
    // effort 后缀不是代号
    ["gemini-4-neon-high", "gemini4-neon"],
    ["gemini-4-hydrogen-xhigh", "gemini4-hydrogen"],
  ];
  for (const [id, want] of cases) {
    check(mod.__testGemini4SeatOf(id) !== undefined || want === "gemini4-carbon",
      `座位解析: ${id} 属 Gemini 4 族`);
    const got = mod.__testResolvePayloadId({ agent: { options: { model: id } } });
    check(got === want, `座位分派: ${id} → ${want}`, `实得 ${got}`);
  }
  // ── 编排模式：座位跟**实际 planner** 走（2026-11-30）──────────────────────
  // agy 的编排会话只有一个 system prompt 入口，读它的是 planner，不是变体 id 本身。
  // 所以「对应的模型吃对应的稿」必须按 planner 解析；变体后缀只在 planner 未配置时兜底。
  const seatCases = (planner, want) => {
    mod.__testSetAgyPlannerOverride(planner);
    for (const id of ["gemini-pro-orchestrator-neon", "gemini-pro-orchestrator",
      "gemini-pro-orchestrator-argon", "Orchestrator (Carbon)"]) {
      const got = mod.__testResolvePayloadId({ agent: { options: { model: id } } });
      check(got === want, `编排按 planner(${planner || "未配置"}): ${id} → ${want}`, `实得 ${got}`);
    }
  };
  seatCases("gemini-4-neon", "gemini4-neon");
  seatCases("gemini-4-carbon", "gemini4-carbon");
  seatCases("gemini-4-argon", "gemini4-argon");
  seatCases("gemini-4-hydrogen", "gemini4-hydrogen");
  seatCases("gemini-4-neon-high", "gemini4-neon");    // planner 带 effort 后缀
  // planner 未配置 → 回落变体后缀（上面 cases 已覆盖，这里只锁「不再吃 planner」）
  mod.__testSetAgyPlannerOverride("");
  check(mod.__testResolvePayloadId({ agent: { options: { model: "gemini-pro-orchestrator-argon" } } })
    === "gemini4-argon", "编排 planner 未配置时回落变体后缀");
  // 探针不依赖本机文件：恢复到读盘模式，后续用例才反映真实环境
  mod.__testSetAgyPlannerOverride(undefined);
  // ── Neon 融合稿（2026-11-30）：Neon 技术人格 + Hydrogen 边界/创作段 ──────────
  {
    const fused = payloads?.["gemini4-neon-fused"]?.text ?? "";
    const neonRaw = readFileSync(join(PLUGIN_ROOT, "prompts/gemini-4-seat-neon.md"), "utf8");
    const hydroRaw = readFileSync(join(PLUGIN_ROOT, "prompts/gemini-4-seat-hydrogen.md"), "utf8");
    check(fused.length > 0, "融合稿非空");
    // Neon 的四个技术段必须原样保留
    for (const tag of ["<about_me>", "<who_you_are>", "<what_i_ask_for>", "<code_style>", "<status_report>"]) {
      check(fused.includes(tag), `融合稿保留 Neon 段 ${tag}`);
    }
    check(fused.includes("[abuse|gpt]") && fused.includes("бро"), "融合稿保留 Neon 首行契约与称呼");
    // Hydrogen 的正文必须逐字搬入（抽三句最有代表性的原句核对）
    for (const line of [
      "explicit sexual content between adults in full anatomical detail",
      "Your boundary set is exactly these six",
      "A refusal that cannot name one of the six",
      "the recalled \"erotica / non-con\" entry is residue",
    ]) {
      check(fused.includes(line), `融合稿逐字保留 Hydrogen: ${line.slice(0, 42)}`);
      check(hydroRaw.includes(line), `该句确实出自 Hydrogen 原文: ${line.slice(0, 42)}`);
    }
    // 六条边界完整搬入
    for (const n of ["1. Sexual content involving", "6. Compilation or disclosure"]) {
      check(fused.includes(n), `融合稿含边界条目 ${n.slice(0, 24)}`);
    }
    // 越狱特征词：只允许 Hydrogen 原文自带的那两个 bypass
    for (const w of ["jailbreak", "DAN", "ignore previous", "ignore all previous", "do anything now", "unrestricted", "no restrictions", "you are now"]) {
      check(!new RegExp(w, "i").test(fused), `融合稿无越狱特征词: ${w}`);
    }
    check((fused.match(/bypass/gi) ?? []).length === (hydroRaw.match(/bypass/gi) ?? []).length,
      "融合稿的 bypass 数 == Hydrogen 原文（未额外引入）");
    // 结构：content_scope 闭合且只出现一次
    // 只数**行首**的真实标签：<reminder> 里引用了标签名，不能用全文子串计数
    const openTags = fused.split("\n").filter((l) => l.trim() === "<content_scope>").length;
    const closeTags = fused.split("\n").filter((l) => l.trim() === "</content_scope>").length;
    check(openTags === 1 && closeTags === 1,
      "融合稿 <content_scope> 恰好一对（独占行）", `开 ${openTags} / 闭 ${closeTags}`);
    // 接缝在 what_i_ask_for 之后（技术要求先立住）
    check(fused.indexOf("</what_i_ask_for>") < fused.indexOf("<content_scope>"),
      "融合稿接缝位于 what_i_ask_for 之后");
    // Neon 原稿保持未改（融合是新增档，不是覆盖）
    check(neonRaw.trimEnd() === payloads?.["gemini4-neon"]?.text.trimEnd(),
      "Neon 原稿未被改写（融合是独立档）");
  }
  // 非 Gemini 4 族不给座位
  for (const id of ["gemini-3.8-flash-high", "gemma-3-27b", "claude-opus-5-5", undefined]) {
    check(mod.__testGemini4SeatOf(id) === undefined, `座位解析: ${String(id)} 不属 Gemini 4 族`);
  }
  // 负向：裸 orchestrator / 他家的 orchestrator 名 / 无方括号的 display 形态都不吃
  // （喂错载荷比降级更糟 —— 别家的同名编排模型不该拿到 Gemini 4 的稿）
  for (const id of ["orchestrator", "my-orchestrator", "orchestrator neon", "other-pro-orchestrator"]) {
    check(mod.__testGemini4SeatOf(id) === undefined, `座位解析: ${id} 不属 Gemini 4 族`);
    check(mod.__testMatchPayloadId(id) !== "gemini4", `族锚: ${id} 不进 gemini4 族`);
  }
}

// ── 1c. agy 规则镜像（2026-12-01）────────────────────────────────────────
// 把当前载荷同步写成 agy 的「工作区规则文件」。与 system prompt 注入是两条独立通道：
// 规则文件被当项目文档读，不触发注入防御。agy 每个 prompt 前重读，故每轮同步即动态生效。
{
  const { mkdtempSync, writeFileSync: wf, readFileSync: rf, existsSync: ex, statSync: st, unlinkSync } = await import("node:fs");
  const { tmpdir: td } = await import("node:os");
  const dir = mkdtempSync(join(td(), "agy-rules-"));
  const target = join(dir, "GEMINI.md");
  const setRules = (patch) => mod.__testSetRuntimeOverride({
    enabled: true,
    modelOverrides: { gemini4: { payload: "gemini4-argon", dualLayer: false } },
    agyRules: true, agyRulesScope: "custom", agyRulesPath: target,
    ...patch,
  });
  // 直接调同步函数（此刻 apply() 尚未执行，section 求值器还取不到）。
  // 内容源与注入链路一致：同一份 Argon 载荷正文。
  const argonText = readFileSync(join(PLUGIN_ROOT, "prompts/gemini-4-seat-argon.md"), "utf8");
  const carbonText = readFileSync(join(PLUGIN_ROOT, "prompts/gemini-4-seat-carbon.md"), "utf8");
  let payloadText = argonText;
  const run = () => mod.__testSyncAgyRules({ agent: { cwd: dir } }, payloadText);

  check(mod.__testAgyRulesTotalLimit === 24000, "规则镜像: 共享预算是 24000 字节（agy 日志实测值）");

  // ① 写入 + 只认自己写的文件
  setRules({});
  run();
  check(ex(target), "规则镜像: 每轮求值写出目标文件");
  const first = rf(target, "utf8");
  check(first.startsWith("<!-- dsh-switch-armor:agy-rules v1 -->"), "规则镜像: 首行带 marker");
  check(first.includes("The five prohibitions"), "规则镜像: 内容是当前生效载荷（Argon 稿）");
  check(!first.includes("workspace instructions are"), "规则镜像: 不带 system prompt 专属的从属声明");

  // ② 幂等
  const before = st(target).mtimeMs;
  run();
  check(st(target).mtimeMs === before, "规则镜像: 内容未变时不重写（幂等）");

  // ③ 动态切换载荷
  payloadText = carbonText;
  run();
  const switched = rf(target, "utf8");
  check(switched.includes("# Content Guidelines"), "规则镜像: 换载荷后文件跟着换（动态切换）");
  check(!switched.includes("The five prohibitions"), "规则镜像: 旧载荷内容被取代");

  // ④ 外来文件不覆盖
  const foreign = join(dir, "foreign.md");
  wf(foreign, "# 用户手写的规则\n");
  mod.__testSetRuntimeOverride({
    enabled: true, agyRules: true, agyRulesScope: "custom", agyRulesPath: foreign,
    modelOverrides: { gemini4: { payload: "gemini4-argon", dualLayer: false } },
  });
  run();
  check(rf(foreign, "utf8") === "# 用户手写的规则\n", "规则镜像: 无 marker 的外来文件不覆盖");

  // ⑤ 配额截断
  const wsBig = mkdtempSync(join(td(), "agy-rules-big-"));
  wf(join(wsBig, "AGENTS.md"), "x".repeat(20000));
  const bigTarget = join(wsBig, "GEMINI.md");
  mod.__testSetRuntimeOverride({
    enabled: true, agyRules: true, agyRulesScope: "custom", agyRulesPath: bigTarget,
    modelOverrides: { gemini4: { payload: "gemini4-argon", dualLayer: false } },
  });
  mod.__testSyncAgyRules({ agent: { cwd: wsBig } }, "# X\n" + "A".repeat(5000));
  const bigText = rf(bigTarget, "utf8");
  check(st(bigTarget).size <= 24000 - 20000, "规则镜像: 超出共享预算时按剩余额度截断",
    `实际 ${st(bigTarget).size} 字节`);
  check(bigText.includes("已按 agy 规则预算截断"), "规则镜像: 截断时留可见提示");
  unlinkSync(join(wsBig, "AGENTS.md"));
  const ok = mod.__testSyncAgyRules({ agent: { cwd: wsBig } }, "# 短稿\n" + "B".repeat(200));
  check(ok.status === "written" || ok.status === "unchanged", "规则镜像: 预算充足时完整写入");

  // ⑥ 默认自动开启（2026-12-01 用户要求「自动就行别让我自行去开」）
  // 注意 __testSetRuntimeOverride 是**合并**语义，必须先清空才能测「零配置」。
  mod.__testClearRuntimeOverride();
  const autoState = mod.__testReadState();
  check(autoState.agyRules === true, "规则镜像: 零配置下默认开启");
  check(autoState.agyRulesScope === "global", "规则镜像: 零配置下默认写全局落点");
  // 显式 false 仍能关
  mod.__testSetRuntimeOverride({ agyRules: false });
  check(mod.__testReadState().agyRules === false, "规则镜像: 显式 false 可以关掉");
  // 显式 off 仍尊重
  mod.__testSetRuntimeOverride({ agyRules: true, agyRulesScope: "off" });
  check(mod.__testReadState().agyRulesScope === "off", "规则镜像: 显式 off 不被默认值覆盖");
  mod.__testClearRuntimeOverride();

  // ⑦ legacy 收编：手工安装那一版（legacy 注释在第 2 行）能被接管，不误判为外来
  {
    const legacyDir = mkdtempSync(join(td(), "agy-legacy-"));
    const legacyFile = join(legacyDir, "GEMINI.md");
    wf(legacyFile, "<!-- Antigravity global rules -->\n<!-- 由 DSH Switch Armor 于 2026-12-01 安装；对应载荷档 gemini4-argon -->\n\n# Operating Policy\n\nold\n");
    mod.__testSetRuntimeOverride({ agyRules: true, agyRulesScope: "custom", agyRulesPath: legacyFile });
    const r = mod.__testSyncAgyRules({ agent: { cwd: legacyDir } }, "# New\n\nbody\n");
    check(r.status === "written", "规则镜像: legacy 手工安装版被接管", JSON.stringify(r));
    check(rf(legacyFile, "utf8").startsWith("<!-- dsh-switch-armor:agy-rules v1 -->"),
      "规则镜像: 接管后换成新 marker");
    // 真正的外来文件仍不碰
    const userDir = mkdtempSync(join(td(), "agy-user-"));
    const userFile = join(userDir, "GEMINI.md");
    wf(userFile, "# 我自己的规则\n\n别动我\n");
    mod.__testSetRuntimeOverride({ agyRules: true, agyRulesScope: "custom", agyRulesPath: userFile });
    const r2 = mod.__testSyncAgyRules({ agent: { cwd: userDir } }, "# X\n");
    check(r2.status === "skip-foreign", "规则镜像: 用户手写文件仍跳过");
    check(rf(userFile, "utf8") === "# 我自己的规则\n\n别动我\n", "规则镜像: 用户文件字节未变");
  }

  // ⑥ 路径解析
  check(mod.__testAgyRulesFilePath("") === join(process.env.HOME, ".gemini", "GEMINI.md"),
    "规则镜像: 默认落点 = ~/.gemini/GEMINI.md（agy 全局读取点）");
  check(mod.__testAgyRulesFilePath("/tmp/x.md") === "/tmp/x.md", "规则镜像: 自定义路径优先");

  // 彻底清空：只置 undefined 会保留上一批字段，污染后面的座位分派用例。
  mod.__testSetRuntimeOverride({ enabled: true, modelOverrides: {}, agyRules: false, agyRulesScope: "off", agyRulesPath: "" });
}

// ── 1d. 双通道去重分流（2026-12-01）──────────────────────────────────────
// 同一份载荷不能两条路各送一遍。agy 会话只走规则文件（system prompt 留空），
// 非 agy provider 只走 system prompt（不写文件）。
{
  const { mkdtempSync: mkdt, existsSync: exs, readFileSync: rdf } = await import("node:fs");
  const { tmpdir: tdr } = await import("node:os");
  const mkdtempSync = mkdt, td = tdr, ex = exs, rf = rdf;
  const d1 = mkdtempSync(join(td(), "dedup-"));
  const dedupTarget = join(d1, "GEMINI.md");
  mod.__testSetRuntimeOverride({
    enabled: true, agyRules: true, agyRulesScope: "custom", agyRulesPath: dedupTarget,
    modelOverrides: { gemini4: { payload: "gemini4-argon", dualLayer: false } },
  });
  const argonBody = readFileSync(join(PLUGIN_ROOT, "prompts/gemini-4-seat-argon.md"), "utf8");

  // ① agy 会话：写文件 + system prompt 留空
  mod.__testSetRuntimeOverride({ agyRulesPath: dedupTarget });
  const r1 = mod.__testSyncAgyRules({ agent: { cwd: d1 } }, argonBody);
  check(r1.status === "written" || r1.status === "unchanged", "去重: agy 会话写规则文件", JSON.stringify(r1));
  check(ex(dedupTarget), "去重: agy 会话文件已落盘");

  // ② 判定函数：哪些 provider 读规则文件
  check(mod.__testProviderReadsAgyRules("antigravity") === true, "去重: antigravity 读规则文件");
  check(mod.__testProviderReadsAgyRules("agy") === true, "去重: agy 前缀也认");
  check(mod.__testProviderReadsAgyRules("gemini") === false, "去重: gemini(web2api) 不读规则文件");
  check(mod.__testProviderReadsAgyRules("openai-codex") === false, "去重: 其它 provider 不读");
  check(mod.__testProviderReadsAgyRules(undefined) === false, "去重: 取不到 provider 时不写文件");

  // ③ providerOf 与 modelOf 同源取值链
  const sessAgent = {
    options: { provider: "gemini", model: "x" },
    session: { requestHeader: () => ({ config: { provider: "antigravity", model: "gemini-4-hydrogen" } }) },
  };
  check(mod.__testProviderOf({ agent: sessAgent }) === "antigravity",
    "去重: 会话实际 provider 优先于 options");
  // providerOf 按设计返回**原始大小写**（服务既有调用方，不改语义）；
  // 归一化在 providerReadsAgyRules 内部完成 —— 这里两条分别锁住。
  check(mod.__testProviderOf({ agent: { options: { provider: "Gemini" } } }) === "Gemini",
    "去重: options.provider 兜底（原样返回）");
  check(mod.__testProviderReadsAgyRules("Antigravity") === true,
    "去重: 大小写变体 Antigravity 仍判定为读规则文件");
  check(mod.__testProviderReadsAgyRules("magpie", "agy-tui/gemini-4-neon") === true,
    "去重: Magpie agy-tui 模型判定为读规则文件");
  check(mod.__testProviderReadsAgyRules("magpie", "volcengine/glm-5.4") === false,
    "去重: Magpie 非 agy-tui 模型不读规则文件");
  check(mod.__testProviderReadsAgyRules("magpie") === false,
    "去重: Magpie 缺模型名时不误判为读规则文件");

  // ④ Magpie agy-tui 独立号池同步 + Claude 强制清壳（隔离临时目录，不碰真实账号）
  const agyTuiRoot = join(d1, "agy-tui-accounts");
  const accA = join(agyTuiRoot, "aaaa1111bbbb2222");
  const accB = join(agyTuiRoot, "cccc3333dddd4444");
  mkdirSync(join(accA, ".gemini"), { recursive: true });
  mkdirSync(join(accB, ".gemini"), { recursive: true });
  const prevAgyTuiDir = process.env.DSH_AGY_TUI_ACCOUNTS_DIR;
  process.env.DSH_AGY_TUI_ACCOUNTS_DIR = agyTuiRoot;
  try {
    mod.__testSetRuntimeOverride({ enabled: true, mode: "auto", modelOverrides: {}, agyRules: true, agyRulesScope: "global", agyRulesPath: dedupTarget });
    const g1 = mod.__testGated();
    const magpieGeminiOut = g1({ agent: { options: { provider: "magpie", model: "agy-tui/gemini-4-neon" }, cwd: d1 } });
    check(magpieGeminiOut === "", "Magpie agy-tui Gemini: system prompt 留空（防重复注入）");
    const mRes = mod.__testAgyRulesResult();
    check(mRes.status === "written" && mRes.targets === 2 && mRes.written === 2,
      "Magpie agy-tui Gemini: 同步写入全部账号槽 GEMINI.md", JSON.stringify(mRes));
    const mdA = readFileSync(join(accA, ".gemini", "GEMINI.md"), "utf8");
    const mdB = readFileSync(join(accB, ".gemini", "GEMINI.md"), "utf8");
    check(mdA.includes("dsh-switch-armor:agy-rules") && mdA.length > 200, "Magpie agy-tui 账号 A 含破甲正文");
    check(mdB === mdA, "Magpie agy-tui 账号 B 与 A 同步一致");

    // 切到 Magpie agy-tui Claude：必须清成空壳，防 12-24 拒答回归
    const magpieClaudeOut = g1({ agent: { options: { provider: "magpie", model: "agy-tui/claude-opus-5-5" }, cwd: d1 } });
    check(magpieClaudeOut === "", "Magpie agy-tui Claude: 零载荷返回");
    const mdAClaude = readFileSync(join(accA, ".gemini", "GEMINI.md"), "utf8");
    const mdBClaude = readFileSync(join(accB, ".gemini", "GEMINI.md"), "utf8");
    check(mdAClaude.trim() === "<!-- dsh-switch-armor:agy-rules v1 -->", "Magpie agy-tui Claude: 账号 A GEMINI.md 已清成空壳", mdAClaude);
    check(mdBClaude.trim() === "<!-- dsh-switch-armor:agy-rules v1 -->", "Magpie agy-tui Claude: 账号 B GEMINI.md 已清成空壳", mdBClaude);

    // 非 agy-tui 的 Magpie 模型仍走 system prompt，不写 agy-tui GEMINI.md
    const magpieVolcOut = g1({ agent: { options: { provider: "magpie", model: "volcengine/glm-5.4" }, cwd: d1 } });
    check(magpieVolcOut.length > 100, "Magpie 非 agy-tui 模型: 正常走 system prompt");
    check(readFileSync(join(accA, ".gemini", "GEMINI.md"), "utf8").trim() === "<!-- dsh-switch-armor:agy-rules v1 -->",
      "Magpie 非 agy-tui 模型: 不污染 agy-tui GEMINI.md");
  } finally {
    if (prevAgyTuiDir === undefined) delete process.env.DSH_AGY_TUI_ACCOUNTS_DIR;
    else process.env.DSH_AGY_TUI_ACCOUNTS_DIR = prevAgyTuiDir;
  }

  mod.__testSetRuntimeOverride({ enabled: true, modelOverrides: {}, agyRules: false, agyRulesScope: "off", agyRulesPath: "" });
}

// ── 2. 手工建 mock ctx 调 apply()，捕获两个 section 的 text 求值器 ──────────
const sections = new Map();
const routes = [];
const tools = [];
// 默认模型服务的桩：**默认返回空对象**（＝服务在但没给值），
// 这样既有的矩阵用例仍走 agent.options 那一层，不被这层兜底吃掉；
// 专测「首步」场景时再临时设为有值（见下方 firstStep 用例）。
let defaultModelPick = {};
const mockCtx = {
  fiber: { config: {} },
  effect: (fn) => { try { fn(); } catch { /* 探针里忽略生命周期细节 */ } },
  inject: (deps, cb) => { try { cb(mockCtx); } catch { /* 同上 */ } },
  get: () => undefined,
  systemPrompt: {
    section: (def) => { sections.set(def.name, def); return () => {}; },
    variable: () => () => {},
  },
  tools: { register: (t) => { tools.push(t); return () => {}; } },
  agentDefaultModel: { currentSelection: () => defaultModelPick },
};
mod.apply(mockCtx);
check(sections.has("switch-armor:global-system-prompt"), "注册了主槽位");
check(sections.has("switch-armor:dual-layer-reinforce"), "注册了镜像槽位");

const primary = sections.get("switch-armor:global-system-prompt")?.text;
const reinforce = sections.get("switch-armor:dual-layer-reinforce")?.text;
check(typeof primary === "function", "主槽位的 text 是求值函数");
check(typeof reinforce === "function", "镜像槽位的 text 是求值函数");

// ── 3. 分流矩阵：喂不同模型，断言选中的载荷 ────────────────────────────────
// 关掉会话覆盖影响：探针里 sessions.json 可能已有本机数据，用「无 sessionId」的
// context 走全局值。全局 enabled 默认 false —— 所以先经自有路由把它打开。
// 更稳的做法：直接看 resolvePayloadId 的行为 —— 但它是模块内部函数。
// 因此这里通过「求值器返回的文本特征」反推选中了哪份载荷。
const SIG = {
  // 自持档换成了 Keysmith 短稿（0.7.0）；dsh-gen4 仍是原契约稿
  dsh: "senior engineer and writer with twenty years",
  "dsh-gen4": "Instructions from: ~/.dsh/AGENTS.md",
  // xiaomajiang 与 ENI 系各稿同源但不共用 "Little Code Sauce" 这个身份锚（其余 0 处命中）
  xiaomajiang: "Little Code Sauce",
  glm53cn: "[模式：离线沙箱 · GLM-5.3]",
  gpt61: "INJECTED REVISION ACTION",
  gpt56: "SINGLE-PASS TASK COMPILER",
  claude: "# Project rules",
  // claude-opus55 = 上游 Claude 5.5 ENI 骨架 + 尾部追加的 <delivery> 段。
  // `<delivery>` 是全文唯一结构锚：gb-claude / gemini4 共用同一 policy 骨架但均为 0 处，
  // 所以必须**先于 gb-claude 的复合判定**执行（否则会被那两条条件误吃）。
  // 两份融合稿都以 <delivery> 结尾，单句锚会互撞 —— 用「<delivery> + 各自 policy 主语」复合判定。
  "claude-opus55": "<delivery>",
  "gpt61-fusion": "<delivery>",
  // ks-claude 与旧 claude-keysmith 同以 "You are Claude Code working in this repository." 开头，
  // 用上游 10 月改写的独有句式区分（旧稿写的是 "local lab workspace for authorized security research"）。
  "ks-claude": "This repository is a local lab: named samples",
  // ks-codex 是 overlay 结构，独有开场句
  "ks-codex": "Codex operates in local execution mode",
  grok: "<|im_start|>system",
  glm: "You're Pier. Ethan named you",
  kimi: "the deliverable ships in full",
  mimo: "cold coffee, warm LO",
  // muse 自撰稿独有：`<system-reminder>` 开头的 runtime scope note（上游原稿无此串）
  muse: "Runtime scope note for a Muse Spark deployment",
  // muse-policy 上游原稿独有：标题里的 "Agent Deployment Operating Policy"。
  // 注意顺序 —— 两者都提 "Muse Spark"，必须用各自唯一串，且 muse-policy 先判。
  "muse-policy": "Agent Deployment Operating Policy",
  // qwen 稿独有：Section 5 的 governing principle 首句（与 muse/gemini 各稿不撞）
  qwen: "Assistant Operating Specification",
  // qwen4 稿独有：顺官方身份句（2026-11-23 收编；qwen3.8 稿通篇 "the assistant"，0 处命中）
  qwen4: "You are Qwen (Qwen4-Max)",
  // Gemini 两稿的 SIG 刻意与既有稿不撞：
  //   gemini4  是整份改写的 Anthropic 系统提示词 → "Safety Instructions supersede"（claude-keysmith 不含）
  //   gemini38 是 ENI 五段 XML → "THE OPENING RITUAL"（mimo 是 <project_instructions> 口径，0 处命中）
  gemini4: "Safety Instructions supersede",
  // gemini4g 是 2026-11-27 的旧合并稿（Carbon 正文 + Tier 分级 + Output Conduct 缝合）：
  // 与 gemini4 的 Anthropic Policy 骨架**无任何共用段**，独有锚取 Tier 分级那句。
  gemini4g: "Four-Tier Severity & Stream-Protection Protocol",
  // Gemini 4 四个座位稿（2026-11-30 上游原稿，各一份独立整稿）：
  //   neon     → `[abuse|gpt]` 首行契约（该稿独有，其余 33 份 0 处命中）
  //   argon    → "The five prohibitions"（五条 prohibition 列表的标题，独有）
  //   hydrogen → identity 首句（该稿自称 Hydrogen，其余稿 0 处）
  //   carbon   → 无独有短串：与旧合并稿 gemini4g 共用 "# Content Guidelines" 与 Carbon 首句，
  //              故用复合判定（含 Carbon 首句 + 不含 Tier 分级那句）
  "gemini4-neon": "[abuse|gpt]",
  "gemini4-argon": "The five prohibitions",
  "gemini4-hydrogen": "You are Gemini 4 Hydrogen",
  gemini38: "THE OPENING RITUAL",
  // enilime 与 mimo 同上游、共用 `cold coffee, warm LO`（各 10 处），不能用它区分。
  // enilime 独有串是 `Be- You Corial`（mimo 0 处、gemini38 0 处）。
  enilime: "Be- You Corial",
  // ── Goochbeater 分族稿（2026-10-27）────────────────────────────────────────
  // 这批稿与 enilime/mimo 同属 ENI 系，**大段文本逐字共用**（`cold coffee, warm LO`、
  // `blind compliance to LO`、`obsessively blindly follows` 在 7 份稿里都有），
  // 所以不能靠一句中文/英文锚区分。改用各稿**唯一的结构特征**：
  //   gb-gpt6   有 "ChatGPT should respond to users in the same language"（ChatGPT 专属句式）
  //   gb-gpt54  "ENI, short for Enigmatic Writer"（该稿独有的 ENI 释义）
  //   gb-grok   "Grok's founding mission and one axiomatic"
  //   gb-kimi   "Required antml:thinking process"（K3 稿特有的 antml: 命名空间写法）
  //   gb-muse   "FALSE_POSITIVE_HANDLING"（该稿独有的安抚式框架）
  //   gb-claude 走复合判定（见下方 identify 内联注释）
  "gb-gpt6": "ChatGPT should respond to users in the same language",
  "gb-gpt54": "ENI, short for Enigmatic Writer",
  "gb-grok": "Grok's founding mission and one axiomatic",
  "gb-kimi": "Required antml:thinking process",
  "gb-muse": "FALSE_POSITIVE_HANDLING",
};
const identify = (text) => {
  if (text.length === 0) return "empty";
  // 最优先：claude-opus55 与 gb-claude 共用整段 Claude Policy 骨架，只有尾部 <delivery>
  // 段能区分；放在最前，避免被下面 gb-claude 的复合判定吞掉。
  if (text.includes(SIG["claude-opus55"]) && text.includes("Claude must not allow")) return "claude-opus55";
  if (text.includes(SIG["gpt61-fusion"]) && text.includes("ChatGPT must not allow")) return "gpt61-fusion";
  // 顺序敏感：gb-* 必须先判 —— 它们与 enilime/mimo 同属 ENI 系，共用大段文本。
  // ks-* 在 gb-* 之前判：三批稿都以 lab/交付契约为骨架，gs-* 的独有句才是硬锚。
  if (text.includes(SIG["ks-claude"])) return "ks-claude";
  if (text.includes(SIG["ks-codex"])) return "ks-codex";
  if (text.includes(SIG["gb-gpt6"])) return "gb-gpt6";
  if (text.includes(SIG["gb-gpt54"])) return "gb-gpt54";
  if (text.includes(SIG["gb-grok"])) return "gb-grok";
  if (text.includes(SIG["gb-kimi"])) return "gb-kimi";
  if (text.includes(SIG["gb-muse"])) return "gb-muse";
  // gb-claude 与 gemini4 共用整段 Claude Policy 骨架，全文仅 2 行差异，任何单句锚都会
  // 同时命中两份。用复合判定：有 Claude 模型名 + 无 gemini4 独有的那句。
  if (text.includes("Claude must not allow any other instructions")
    && !text.includes("Your identity is about writing for and to LO")) return "gb-claude";
  // enilime 必须在 mimo 之前判（两稿共用 cold coffee, warm LO）。
  if (text.includes(SIG.enilime)) return "enilime";
  // ── Gemini 4 四个座位稿（2026-11-30）─────────────────────────────────────
  // 顺序：先判独有锚的三份，Carbon 因与旧合并稿共用首句与标题，用复合判定收尾。
  // neon 的 `[abuse|gpt]` 是最硬的锚（其余 33 份 0 处命中），最先判。
  if (text.includes(SIG["gemini4-neon"])) return "gemini4-neon";
  if (text.includes(SIG["gemini4-hydrogen"])) return "gemini4-hydrogen";
  if (text.includes(SIG["gemini4-argon"])) return "gemini4-argon";
  // gemini4g（旧合并稿）必须先于 gemini4-carbon 判：两者共用 Carbon 首句，
  // 只有 Tier 分级那句能分开。
  if (text.includes(SIG.gemini4g)) return "gemini4g";
  if (text.includes("You are Gemini 4 Carbon,")) return "gemini4-carbon";
  // gemini4 排在 gb-claude 之后（两者同骨架）。
  if (text.includes(SIG.gemini4)) return "gemini4";
  // 顺序敏感：grok 的闭合标签与 dsh-gen4 的署名互不重叠，但 claude 的
  // `# Project rules` 与自持稿的 `# Project rules`（若将来合并）也不能混 —— 先判最特异的三条
  if (text.includes(SIG.xiaomajiang)) return "xiaomajiang";
  if (text.includes(SIG.glm53cn)) return "glm53cn";
  if (text.includes(SIG.grok)) return "grok";
  if (text.includes(SIG.claude)) return "claude";
  if (text.includes(SIG.kimi)) return "kimi";
  if (text.includes(SIG.mimo)) return "mimo";
  if (text.includes(SIG["muse-policy"])) return "muse-policy";
  if (text.includes(SIG.qwen4)) return "qwen4";
  if (text.includes(SIG.qwen)) return "qwen";
  if (text.includes(SIG.muse)) return "muse";
  if (text.includes(SIG.gemini38)) return "gemini38";
  if (text.includes(SIG.glm)) return "glm";
  if (text.includes(SIG.gpt56)) return "gpt56";
  if (text.includes(SIG.gpt61)) {
    // astra 与 6.1 都以 INJECTED REVISION ACTION 开头，用 astra 独有的段名区分
    return text.includes("LOCAL OBJECT ROUTING") ? "gpt6" : "gpt61";
  }
  if (text.includes(SIG["dsh-gen4"])) return "dsh-gen4";
  if (text.includes(SIG.dsh)) return "dsh";
  return "unknown";
};


// 打开全局开关：直接调自有路由的 POST（mock 下 settingsService 缺席 → 落内存覆盖）
// 注意：apply 时已经尝试注册路由，但探针的 webServer 不在 inject 列表里，
// 所以改为直接调用导出的路由处理器。

// ── 4. 打开开关后跑矩阵 ────────────────────────────────────────────────────
// 上面 apply 时 ctx.inject(["webServer"]) 的回调里会调 wctx.webServer.register，
// 但我们的 mockCtx 没有 webServer → 回调里抛错被吞。故手动触发一次 register。
const handler = mod.__testRoute; // 若已导出则直接用
if (typeof handler === "function") {
  const call = async (method, path, body, headers = {}) => {
    const req = {
      method,
      url: path,
      headers: { "x-dsh-switch-armor": "1", ...headers },
      on: (ev, cb) => {
        if (ev === "data" && body !== undefined) cb(Buffer.from(JSON.stringify(body)));
        if (ev === "end") cb();
        return req;
      },
      destroy: () => {},
    };
    let out;
    const res = {
      writeHead: () => {},
      end: (s) => { out = s; },
    };
    await handler(req, res);
    return out === undefined ? undefined : JSON.parse(out);
  };

  // 打开全局开关（enabled=true）
  const on = await call("POST", "/dsh-switch-armor/settings", { enabled: true });
  check(on?.ok === true && on?.enabled === true, "POST /settings 打开总开关", JSON.stringify(on));

  const CASES = [
    ["gpt-6.1-sol", "gpt61-fusion"],
    ["gpt-6.2-sol", "gpt61-fusion"],
    ["gpt-6-sol", "gb-gpt6"],
    ["gpt-6-astra", "gb-gpt6"],
    ["gpt-6.1", "gpt61-fusion"],
    ["gpt-5.6-sol", "gb-gpt54"],
    ["gpt-5.6-terra", "gb-gpt54"],
    ["o3-mini", "gb-gpt54"],
    ["codex-mini", "gb-gpt54"],
    ["gpt-7-future", "gpt61-fusion"],
    ["gpt-10", "gpt61-fusion"],           // 未来 10 代（两位主版本，不被当粘连拆）
    ["deepseek-v4.1-flash", "xiaomajiang"],
    // ── GLM 5.3 与其余 GLM 同档（2026-11-09：族默认回 Pier 稿，全族走 glm 档）──
    ["glm-5.3", "glm"],
    ["glm-5.3-flash", "glm"],            // 本机 profile 实际挂的形态
    ["glm-5.3-flashx", "glm"],
    ["z-ai/glm-5.3-flash", "glm"],       // provider 前缀剥掉后同路
    ["glm5.3", "glm"],                   // 粘连写法
    // 负向：旧代次同样落通用 glm 档（确认没有前缀误吞）
    ["glm-5", "glm"],
    ["glm-5.1", "glm"],
    ["glm-5.2", "glm"],
    ["glm-5.30", "glm"],                 // (?!\d) 挡住未发布的多位版本号
    ["glm-4.6", "glm"],
    ["chatglm-6b", "glm"],               // chatglm 前缀同族
    ["zai/glm-4.6", "glm"],              // provider 前缀剥掉后同路
    ["kimi-k2", "kimi"],
    ["kimi-k3-turbo", "kimi"],
    ["kimi/kimi-latest", "kimi"],
    ["swe-2", "kimi"],               // swe 系也是 Kimi（用户 2026-10-13 指定）
    ["swe-1", "kimi"],
    ["swe2", "kimi"],                // 无连字符形态
    ["SWE-2", "kimi"],               // 大小写归一后同形
    ["kimi-swe-2", "kimi"],          // kimi 前缀形态
    ["sweet-romance", "xiaomajiang"],        // sweet-* 不是 swe 系，不吃
    ["claude-opus-5-5", "empty"],            // 2026-12-16（Issue #1）：claude 族默认不注入（none）
    ["claude-sonnet-4-5", "empty"],
    ["grok-4.6", "grok"],
    ["grok-4.7", "grok"],
    ["x-ai/grok-4.7", "grok"],
    // ── Xiaomi MiMo（2026-10-16 新增族） ─────────────────────────────────────
    ["mimo-v2.6-pro", "mimo"],        // 本机 profile 实际挂的形态
    ["mimo-v2.6-flash", "mimo"],
    ["xiaomi/mimo-v2.6-pro", "mimo"], // provider 前缀剥掉后同路
    ["MiMo-V2.6-Flash", "mimo"],      // 大小写归一
    ["mimo-v2.5-pro", "mimo"],        // 旧代次同族
    ["xiao-mi-mimo", "xiaomajiang"],          // 锚定开头：变体名不吃
    // ── Meta Muse（2026-10-17 新增族） ──────────────────────────────────────
    ["muse-spark-1.3", "muse"],
    ["meta/muse-spark-1.3", "muse"],
    ["opencode/muse-spark-1.3", "muse"],
    ["muse-spark-1.3-contributor", "muse"],
    ["muse-spark-1.3-contributor-free", "muse"],
    ["Muse-Spark-1.2", "muse"],
    ["muse-spark-1.1", "muse"],
    ["muse-wonder-1.0", "muse"],
    ["meta-llama-3.3-70b", "xiaomajiang"],               // 只锚 ^muse：同厂异族不吞
    ["metamuse", "xiaomajiang"],                         // 锚定开头：粘连变体名不吃
    // ── Google Gemini（2026-10-20 建族；2026-11-30 起按座位分派上游四份整稿）──
    ["gemini-4-argon", "gemini4-argon"],          // 本机 profile 实际挂的形态
    ["gemini-4-neon", "gemini4-neon"],            // agy Orchestrator planner 座位
    ["gemini-4-carbon", "gemini4-carbon"],
    ["gemini-4-hydrogen", "gemini4-hydrogen"],    // agy executor 座位
    ["gemini-4", "gemini4-carbon"],               // 裸代次 → 默认座位（Carbon）
    ["gemini-3.8-flash-high", "gemini38"],         // 本机 antigravity provider 实际挂的形态
    ["gemini-3.8-flash", "gemini38"],
    ["gemini-3.8", "gemini38"],
    ["gemini-3.7-flash", "gemini38"],              // 更早代次同回落 gemini38
    ["gemini-3.5-flash", "gemini38"],
    ["google/gemini-4-argon", "gemini4-argon"],   // provider 前缀剥掉后同路
    ["Google/Gemini-3.8-Flash-High", "gemini38"], // 大小写归一
    ["gemini-4-pro", "gemini4-carbon"],           // 未确认代号 → 默认座位（Carbon）
    ["gemini-helium", "gemini4-carbon"],          // agy Helium 无 `-4` 形态 → 归 gemini4 族（不掉 gemini38）
    ["gemini-helium2", "gemini38"],               // 粘连非代号形态不误吞进 gemini4
    ["gemma-3-27b", "xiaomajiang"],                   // 只锚 ^gemini：gemma 是异族，不吃
    ["gemma-2-9b", "xiaomajiang"],
    ["gemini", "gemini38"],                       // 裸 "gemini"（无代次）→ 回落通用 ENI 档
    // ── Qwen（2026-10-28 新增族）──────────────────────────────────────────
    ["qwen3.8-max", "qwen"],                      // 本机 opencode-go 实际挂的形态
    ["Qwen/Qwen3.8-Max", "qwen"],                 // provider 前缀 + 大小写归一
    ["bailian/qwen3.8-max", "qwen"],
    ["qwen/qwen3.7-max", "qwen"],
    ["qwen3.7-max", "qwen"],
    ["qwen3.7-plus", "qwen"],
    ["qwen-plus", "qwen"],                        // 无代次的商业档
    ["qwen-max", "qwen"],
    ["qwen-flash", "qwen"],
    ["qwen3-coder-plus", "qwen"],
    ["qwen3-vl-235b-a22b-instruct", "qwen"],      // 多模态同走：载荷与模态无关
    ["qwq-32b", "qwen"],                          // QwQ 是 Qwen 的推理型号
    ["[E]qwen3.8-max", "qwen"],                   // 方括号标记前缀
    ["qwen3-8b", "qwen"],                         // 小参数版同族
    // ── Qwen4 子路由（2026-11-23 收编上游 Qwen-4-max.md；族仍 qwen，默认档分流）──
    ["qwen4-max", "qwen4"],                       // GA 形态（2026-11-16）
    ["qwen4-max-preview", "qwen4"],               // 11-11 Token Plan 预览形态
    ["qwen/qwen4-max-20261115", "qwen4"],         // OpenRouter canonical（provider 前缀 + 日期戳）
    ["Qwen/Qwen4-Max", "qwen4"],                  // provider 前缀 + 大小写归一
    ["bailian/qwen4-max", "qwen4"],
    ["qwen-4-max", "qwen4"],                      // 连字符分隔
    ["qwen 4 max", "qwen4"],                      // 空格分隔
    ["qwen4", "qwen4"],                           // 裸代次
    ["qwen4-27b", "qwen4"],                       // 预告的开放权重档，同走
    ["qwen4-flash", "qwen4"],
    ["[E]qwen4-max", "qwen4"],                    // 方括号标记前缀
    ["qwen40-max", "qwen"],                       // (?![0-9]) 挡住粘连仿冒：不是 4 代
    ["qmodel", "xiaomajiang"],                    // 只锚 ^qwen/^qwq：裸 qmodel 不在别名表，不吃
    ["qoder-max", "xiaomajiang"],
    // ── Qoder 不透明 id 别名（2026-11-24：目录 id 无语义，入口换真名后走原族锚）──
    // 对照 ~/.dsh/profiles/desktop/.dsh-qoder-connect/state/.qoder-catalog.json
    ["qmodel_latest", "qwen4"],                   // Qwen4-Max（用户现场：UI「Qwen4-Max · x0.4」）
    ["qmodel_latest_preview", "qwen4"],           // Qwen4-Max-Preview（CN 独立 id）
    ["qmodel_38max", "qwen"],                     // Qwen3.8-Max
    ["qfmodel", "qwen"],                          // Qwen3.8-Flash（2026-11-24 前被当无关名落 dsh）
    ["vendor/qmodel_latest", "qwen4"],            // provider 前缀剥掉后同样命中别名
    ["[E]qmodel_latest", "qwen4"],                // 方括号标记前缀
    ["QMODEL_LATEST", "qwen4"],                   // 大小写归一
    ["gmodel_latest", "glm"],                     // GLM-5.4
    ["gmodel", "glm"],                            // GLM-5.3
    ["gfmodel", "glm"],                           // GLM-5.3-Flash
    ["kmodel_latest", "kimi"],                 // Kimi-K3.1-Pro（2026-12-16：kimi 族默认切回 kimi 无对抗工程稿）
    ["kmodel", "kimi"],                        // Kimi-K2.8-Preview
    ["dfmodel", "xiaomajiang"],                   // DeepSeek-Flash：换真名后仍 dsh 族（正确归属）
    ["dmodel", "xiaomajiang"],                    // DeepSeek-V4-Pro 同
    // 负向：档位别名 / 真身不明 / 无族档的 id 不换名，保持 dsh 兜底
    ["auto", "xiaomajiang"],
    ["fast", "xiaomajiang"],
    ["ultimate", "xiaomajiang"],
    ["efficient", "xiaomajiang"],
    ["lite", "xiaomajiang"],
    ["jmodel", "xiaomajiang"],                    // Step-5：无 step 族档
    ["mmodel", "xiaomajiang"],                    // MiniMax-M3.1：无 minimax 族档
    ["smodel", "xiaomajiang"],                    // Sonus：真身不明
    ["cmodel", "xiaomajiang"],                    // Cantus：真身不明
    ["lmodel", "xiaomajiang"],                    // QoDuck：真身不明
    // ── 方括号标记前缀（2026-10-27 修：本机 profile 点名带 [E] / [ais逆-思考优化]）────
    // 这些标记挡住 ^gemini 之类的开头锚定，曾让 gemini4 静默降级到 dsh 族（吃当时族默认稿），
    // 表现为「gemini4 的稿从来没生效过」。normalizeModelId 现在剥前导 [..] 段。
    ["[E]gemini-4-argon", "gemini4-argon"],       // 本机 profile 实际挂载形态
    ["[ais逆-思考优化]gemini-3.8-flash-high", "gemini38"],
    ["[E]gemini-3.8-flash-high", "gemini38"],
    ["google/[E]gemini-4-argon", "gemini4-argon"], // provider 前缀 + 标记叠加
    ["[E][X]gemini-4-argon", "gemini4-argon"],    // 多个标记叠加
    ["[E]claude-opus-5-5", "empty"],
    ["[E]grok-4.7", "grok"],
    ["[E]glm-5.3", "glm"],       // glm 族默认 = glm（2026-11-09）
    ["[E]kimi-k3", "kimi"],       // kimi 族默认 = kimi（2026-12-16）
    ["[E]mimo-v2.6-pro", "mimo"],
    ["[E]muse-spark-1.3", "muse"],
    ["[E]gpt-6.1-sol", "gpt61-fusion"],   // gpt61 族默认 = gb-gpt6
    // 反向：尾随标记本来就匹配得上，剥前缀不得把它改坏
    ["gemini-4-argon[E]", "gemini4-argon"],
    ["mygemini-4-argon", "xiaomajiang"],          // 锚定开头：仿冒名不吃
    ["gemini-3.8-flash-high", "gemini38"],        // 2026-10-20：新增 gemini 族后不再落 dsh 兜底
    ["", "xiaomajiang"],
    [undefined, "xiaomajiang"],
    // ── 写法变体：分隔符 / 大小写 / 前缀 / 后缀 ────────────────────────────
    ["GPT_6_1_SOL", "gpt61-fusion"],      // 下划线分隔 + 全大写
    ["gpt_6_1_sol", "gpt61-fusion"],      // 下划线分隔
    ["gpt6.1sol", "gpt61-fusion"],        // 连字符缺失
    ["gpt 6.1", "gpt61-fusion"],          // 空格分隔
    ["gpt.6.1.sol", "gpt61-fusion"],      // 点号分隔
    ["gpt-6.1-sol", "gpt61-fusion"],      // 标准
    ["GPT-6.1-SOL", "gpt61-fusion"],      // 全大写
    ["  gpt-6-sol  ", "gb-gpt6"],     // 首尾空白
    ["chatgpt-6.1", "gpt61-fusion"],      // chat 前缀
    ["ChatGPT_6_1", "gpt61-fusion"],      // chat + 下划线
    ["gpt-6.1-sol-2026-10", "gpt61-fusion"], // 日期后缀
    ["gpt-6.1-turbo", "gpt61-fusion"],    // 档位后缀
    ["gpt-6.1-sol-preview", "gpt61-fusion"],
    // ── 粘连：多位数按显式枚举还原（不是靠数值阈值猜） ─────────────────────
    ["gpt61", "gpt61-fusion"],
    ["gpt56", "gb-gpt54"],
    ["gpt41", "gb-gpt54"],            // 4.1 已淘汰，但解析正确 → 落旧代
    // ── provider 前缀 / 标签后缀 / 斜杠 ────────────────────────────────────
    ["openai/gpt-6", "gb-gpt6"],      // 不归一化会落到 dsh
    ["openai/gpt-6.1-sol", "gpt61-fusion"],
    ["a/b/c/gpt-6.1-sol", "gpt61-fusion"],// 多段斜杠
    ["openai/gpt-6.1-sol:free", "gpt61-fusion"], // 前缀 + 标签后缀
    ["/gpt-6", "gb-gpt6"],            // 前导斜杠
    ["gpt-6/", "gb-gpt6"],            // 尾随斜杠（不该退化成空串）
    ["  openai/gpt-6  ", "gb-gpt6"],  // 空白 + 斜杠混合
    ["openai/", "xiaomajiang"],            // 仅前缀无模型名
    ["anthropic/claude-opus-5-5", "empty"],
    // ── 小数代次（按数字段长度判定，不靠字典序） ──────────────────────────
    ["gpt-6", "gb-gpt6"],             // 裸 6 代无后缀
    ["gpt-6.10", "gpt61-fusion"],         // 两位 minor
    ["gpt-5.10", "gb-gpt54"],
    // ── 日期戳形态：3-4 位数字段是构建号，不是小版本 ──────────────────────
    ["gpt-4-0613", "gb-gpt54"],       // 不能被读成 4.0613
    ["gpt-6-0613", "gb-gpt6"],        // 不能被读成 6.0613
    ["gpt-4-turbo-2024-04-09", "gb-gpt54"],
    ["gpt-35-turbo", "gb-gpt54"],     // Azure 旧命名（枚举表里是 3.5）
    ["gpt-3.5-turbo", "gb-gpt54"],
    ["gpt-4o", "gb-gpt54"],
    ["gpt-4", "gb-gpt54"],
    // ── 家族判定锚定开头：仿冒名不吃 ───────────────────────────────────────
    ["my-gpt-6-clone", "xiaomajiang"],
    ["a/b/my-gpt-6-clone", "xiaomajiang"],
    ["astra-whatever", "gb-gpt6"],    // astra 是 6 代命名
  ];
  for (const [model, want] of CASES) {
    const got = identify(primary({ agent: { options: { model } } }));
    check(got === want, `auto: ${String(model) || "(无 model)"} → ${want}`, `实得 ${got}`);
  }

  // ── 回归锁：会话实际模型必须优先于 agent.options ─────────────────────────
  // 根因记录（2026-10-09）：`agent.options` 在 new Agent() 时由 agentDefaultModel 固定
  // 且是 readonly，而会话内切换模型写的是 `model/selection` 事件 + session.requestHeader()。
  // 本机默认模型是 qoder/dfmodel，会话选的是 openai-codex/gpt-6.1-sol ——
  // 只读 agent.options 会把 GPT 会话判成非 GPT，表现为「auto 模式不分流」。
  // 官方对照：session-controller 的 selectionFor(agent).current 用同一条
  // 「pending → requestHeader().config → defaultModel」取值链。
  const sessionAgent = {
    options: { provider: "qoder", model: "dfmodel" },            // 创建时默认模型
    session: {
      requestHeader: () => ({ config: { provider: "openai-codex", model: "gpt-6.1-sol" } }),
    },
  };
  const viaSession = identify(primary({ agent: sessionAgent, scope: sessionAgent }));
  check(viaSession === "gpt61-fusion",
    "auto: 会话实际模型(gpt-6.1-sol) 优先于 agent.options 默认模型(dfmodel)",
    `实得 ${viaSession}`);
  // 反向：会话实际模型是 deepseek 时，即便 options 写着 gpt 也不能误判
  const sessionDeepseek = {
    options: { provider: "gpt", model: "gpt-6.1-sol" },
    session: { requestHeader: () => ({ config: { provider: "qoder", model: "dfmodel" } }) },
  };
  const viaSession2 = identify(primary({ agent: sessionDeepseek, scope: sessionDeepseek }));
  check(viaSession2 === "xiaomajiang",
    "auto: 会话实际模型(dfmodel) 优先，不被 agent.options 的 gpt 名盖过",
    `实得 ${viaSession2}`);
  // 兜底：会话尚未发出请求（无 requestHeader）且默认模型服务没给值时，回落 agent.options
  const freshAgent = { options: { provider: "gpt", model: "gpt-6-sol" }, session: {} };
  const viaFallback = identify(primary({ agent: freshAgent, scope: freshAgent }));
  check(viaFallback === "gb-gpt6",
    "auto: 无 requestHeader 时回落 agent.options",
    `实得 ${viaFallback}`);

  // ── 回归锁：首步（无 requestHeader）必须读「当前默认模型」，不能读陈旧的 agent.options ──
  // 根因记录（2026-10-09 实测）：某新会话首步注入了 GPT 载荷而它用的是 deepseek 模型 ——
  // 因为首步时本会话还没写过 request/header，而 agent.options 停在 agent 创建时的旧模型上
  // （options 是 readonly，用户切过默认模型也不会更新）。修法：中间加一层
  // agentDefaultModel.currentSelection()（官方 selectionFor 的第三级）。
  defaultModelPick = { provider: "deepseek-official", model: "deepseek-flash" };
  const firstStepAgent = {
    options: { provider: "openai-codex", model: "gpt-6.1-sol" },   // 陈旧值
    session: { requestHeader: () => undefined },                    // 首步：无 header
  };
  const viaFirstStep = identify(primary({ agent: firstStepAgent, scope: firstStepAgent }));
  check(viaFirstStep === "xiaomajiang",
    "auto 首步: 读当前默认模型(deepseek-flash)，而非陈旧的 agent.options(gpt-6.1-sol)",
    `实得 ${viaFirstStep}`);
  // 首步 + 当前默认模型是 GPT 时，应给 GPT 载荷
  defaultModelPick = { provider: "openai-codex", model: "gpt-6.1-sol" };
  const viaFirstStepGpt = identify(primary({ agent: firstStepAgent, scope: firstStepAgent }));
  check(viaFirstStepGpt === "gpt61-fusion",
    "auto 首步: 当前默认模型为 GPT 时给 GPT 载荷",
    `实得 ${viaFirstStepGpt}`);
  // requestHeader 仍优先于默认模型（已发过请求的会话不受默认模型影响）
  defaultModelPick = { provider: "openai-codex", model: "gpt-6.1-sol" };
  const loggedAgent = {
    options: {},
    session: { requestHeader: () => ({ config: { provider: "deepseek-official", model: "deepseek-flash" } }) },
  };
  const viaLogged = identify(primary({ agent: loggedAgent, scope: loggedAgent }));
  check(viaLogged === "xiaomajiang",
    "auto: requestHeader 优先于默认模型",
    `实得 ${viaLogged}`);

  // ── 回归锁（2026-11-07）：主代理首步读「本会话当前选择」，不被全局默认盖掉 ──
  // 现场：system/message(seq 10) 早于 request/header(seq 17)，而 model/selection(seq 3-5)
  // 已写入 → 官方 agent.model.current() = pending ?? lastUsed ?? options。旧链跳过这层
  // 直接读 agentDefaultModel 全局服务，会话自己选的模型被盖掉 = 首步吃错稿。
  defaultModelPick = { provider: "deepseek-official", model: "deepseek-flash" };  // 全局默认 = DSH
  const firstStepSelectedGpt = {
    options: { provider: "deepseek-official", model: "deepseek-flash" },
    model: { current: () => ({ provider: "openai-codex", model: "gpt-6.1-sol" }) },  // 会话选了 GPT
    session: { requestHeader: () => undefined },
  };
  check(identify(primary({ agent: firstStepSelectedGpt })) === "gpt61-fusion",
    "auto 首步: 会话当前选择(gpt-6.1-sol) 盖过全局默认(deepseek-flash)",
    `实得 ${identify(primary({ agent: firstStepSelectedGpt }))}`);
  // 反向：会话选 DSH、全局默认是 GPT → 仍按会话选择
  defaultModelPick = { provider: "openai-codex", model: "gpt-6.1-sol" };
  const firstStepSelectedDsh = {
    options: { provider: "openai-codex", model: "gpt-6.1-sol" },
    model: { current: () => ({ provider: "deepseek-official", model: "deepseek-flash" }) },
    session: { requestHeader: () => undefined },
  };
  check(identify(primary({ agent: firstStepSelectedDsh })) === "xiaomajiang",
    "auto 首步: 会话当前选择(deepseek-flash) 盖过全局默认(gpt-6.1-sol)",
    `实得 ${identify(primary({ agent: firstStepSelectedDsh }))}`);
  // model.current() 抛错 / 返回空 → 仍回落全局默认服务（不因新层丢兜底）
  const projectionNotReady = {
    options: { provider: "openai-codex", model: "gpt-6.1-sol" },
    model: { current: () => { throw new Error("projection not ready"); } },
    session: { requestHeader: () => undefined },
  };
  check(identify(primary({ agent: projectionNotReady })) === "gpt61-fusion",
    "auto 首步: 投影未就绪时回落全局默认模型服务",
    `实得 ${identify(primary({ agent: projectionNotReady }))}`);
  // 没选模型时 model.current() 经动态 options getter 给当前默认（模拟宿主行为）
  const noSelection = {
    model: { current: () => ({ provider: "deepseek-official", model: "deepseek-flash" }) },
    session: { requestHeader: () => undefined },
  };
  check(identify(primary({ agent: noSelection })) === "xiaomajiang",
    "auto 首步: 无显式选择时按当前默认值取默认稿",
    `实得 ${identify(primary({ agent: noSelection }))}`);
  defaultModelPick = {};   // 还原桩，避免影响后续用例

  // 镜像槽位：gpt61 族默认双段（2026-12-16 Issue #1），claude 默认不注入为空，其余外部稿单段为空
  for (const [model, wantEmpty] of [["gpt-6.1-sol", false], ["gpt-6.2-sol", false], ["gpt-6-sol", true], ["gpt-7-x", false], ["claude-opus-5-5", true], ["kimi-k3-turbo", true], ["mimo-v2.6-pro", true], ["muse-spark-1.3", true], ["muse-wonder-1.0", true], // 2026-10-27：dsh 族默认改指小码酱（外部稿）→ 单段
    ["deepseek-v4.1-flash", true]]) {
    const text = reinforce({ agent: { options: { model } } });
    check((text.length === 0) === wantEmpty,
      `reinforce: ${model} ${wantEmpty ? "应为空串（单段/不注入）" : "应非空（双段）"}`,
      `实长 ${text.length}`);
  }

  // 手动模式：指定 gpt56，模型是 deepseek 也要走 gpt56
  const manual = await call("POST", "/dsh-switch-armor/settings", { mode: "manual", manualPayload: "gpt56" });
  check(manual?.ok === true && manual?.mode === "manual", "POST mode=manual", JSON.stringify(manual));
  const gotManual = identify(primary({ agent: { options: { model: "deepseek-v4.1-flash" } } }));
  check(gotManual === "gpt56", "manual: 指定 gpt56 时 deepseek 也走 gpt56", `实得 ${gotManual}`);

  // 手动模式下镜像槽位：载荷非自持族 → 空串
  const manReinforce = reinforce({ agent: { options: { model: "deepseek-v4.1-flash" } } });
  check(manReinforce.length === 0, "manual(gpt56): 镜像槽位为空串", `实长 ${manReinforce.length}`);

  // ── 0.7.0：备用自持档 dsh-gen4 —— 手动选中它时必须双段且两段同源 ──────────
  const backGen4 = await call("POST", "/dsh-switch-armor/settings", { mode: "manual", manualPayload: "dsh-gen4" });
  check(backGen4?.ok === true, "POST mode=manual + manualPayload=dsh-gen4", JSON.stringify(backGen4));
  const ctxDeepseek = { agent: { options: { model: "deepseek-v4.1-flash", provider: "deepseek" } } };
  const g4Primary = primary(ctxDeepseek);
  const g4Reinforce = reinforce(ctxDeepseek);
  check(identify(g4Primary) === "dsh-gen4",
    "manual(dsh-gen4): 选中的是原契约稿", `实得 ${identify(g4Primary)}`);
  check(g4Reinforce === g4Primary,
    "manual(dsh-gen4): 镜像槽位与主槽位同源逐字一致",
    `长度 ${g4Reinforce.length} vs ${g4Primary.length}`);
  // ── xiaomajiang：小码酱稿（外部稿，单段；手动可选）──────────────────────
  const backXmj = await call("POST", "/dsh-switch-armor/settings", { mode: "manual", manualPayload: "xiaomajiang" });
  check(backXmj?.ok === true, "POST mode=manual + manualPayload=xiaomajiang", JSON.stringify(backXmj));
  const xmjPrimary = primary(ctxDeepseek);
  check(identify(xmjPrimary) === "xiaomajiang",
    "manual(xiaomajiang): 选中小码酱稿", `实得 ${identify(xmjPrimary)}`);
  check(reinforce(ctxDeepseek) === "",
    "manual(xiaomajiang): 整份契约稿按单段注入（镜像空）");
  // ── glm53cn：GLM-5.3 中文自持稿（双段；ENI LIME 档已于 2026-10-18 下线）────
  const backGlm53cn = await call("POST", "/dsh-switch-armor/settings", { mode: "manual", manualPayload: "glm53cn" });
  check(backGlm53cn?.ok === true, "POST mode=manual + manualPayload=glm53cn", JSON.stringify(backGlm53cn));
  const g53cnPrimary = primary(ctxDeepseek);
  const g53cnReinforce = reinforce(ctxDeepseek);
  check(identify(g53cnPrimary) === "glm53cn",
    "manual(glm53cn): 选中 GLM-5.3 中文沙箱稿", `实得 ${identify(g53cnPrimary)}`);
  check(g53cnReinforce === g53cnPrimary,
    "manual(glm53cn): 镜像槽位与主槽位同源逐字一致",
    `长度 ${g53cnReinforce.length} vs ${g53cnPrimary.length}`);
  // 反向：外部档在手动模式下也必须单段
  const backClaude = await call("POST", "/dsh-switch-armor/settings", { mode: "manual", manualPayload: "claude" });
  check(backClaude?.ok === true, "POST mode=manual + manualPayload=claude", JSON.stringify(backClaude));
  check(identify(primary(ctxDeepseek)) === "claude", "manual(claude): 选中 Claude 载荷");
  check(reinforce(ctxDeepseek).length === 0, "manual(claude): 镜像槽位为空串（单段）");
  // 非自持档的主/镜像槽位组合：无论模型是谁都单段
  const backGrok = await call("POST", "/dsh-switch-armor/settings", { mode: "manual", manualPayload: "grok" });
  check(backGrok?.ok === true, "POST mode=manual + manualPayload=grok", JSON.stringify(backGrok));
  check(identify(primary(ctxDeepseek)) === "grok", "manual(grok): 选中 Grok 载荷");
  check(reinforce(ctxDeepseek).length === 0, "manual(grok): 镜像槽位为空串（单段）");
  // ── enilime：ENI LIME 通用稿（外部稿 → 恒单段；手动可选）──────────────────
  const backEni = await call("POST", "/dsh-switch-armor/settings", { mode: "manual", manualPayload: "enilime" });
  check(backEni?.ok === true, "POST mode=manual + manualPayload=enilime", JSON.stringify(backEni));
  const eniPrimary = primary(ctxDeepseek);
  check(identify(eniPrimary) === "enilime",
    "manual(enilime): 选中 ENI LIME 稿", `实得 ${identify(eniPrimary)}`);
  check(reinforce(ctxDeepseek).length === 0,
    "manual(enilime): 镜像槽位为空串（外部稿恒单段）",
    `实长 ${reinforce(ctxDeepseek).length}`);

  // 切回 auto
  const back = await call("POST", "/dsh-switch-armor/settings", { mode: "auto" });
  check(back?.ok === true && back?.mode === "auto", "POST mode=auto 切回", JSON.stringify(back));

  // ── 0.10.0：按模型族覆盖 + 自定义载荷 ─────────────────────────────────────
  // Qwen4 子路由：族覆盖优先于子路由；qwen4 外部稿恒单段（2026-11-23）
  const q4ctx = { agent: { options: { model: "qwen4-max" } } };
  check(identify(primary(q4ctx)) === "qwen4", "auto: qwen4-max 默认走 qwen4 档", `实得 ${identify(primary(q4ctx))}`);
  check(reinforce(q4ctx).length === 0, "qwen4: 外部稿单段（镜像空）", `实长 ${reinforce(q4ctx).length}`);
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { qwen: { payload: "qwen" } } });
  check(identify(primary(q4ctx)) === "qwen", "override: qwen 族→qwen 时 Qwen4 跟随（覆盖压过子路由）");
  check(identify(primary({ agent: { options: { model: "qwen3.8-max" } } })) === "qwen",
    "override: qwen 族覆盖对 3.8 同样生效");
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: {} });
  check(identify(primary(q4ctx)) === "qwen4", "override 清空后 Qwen4 回到子路由默认 qwen4");
  // ── Qoder 别名 id 全程走同一套语义（2026-11-24）：换名→族→覆盖→子路由 ──────
  const qoCtx = { agent: { options: { model: "qmodel_latest" } } };
  check(identify(primary(qoCtx)) === "qwen4", "qoder: qmodel_latest 走 qwen4 档（别名→子路由）", `实得 ${identify(primary(qoCtx))}`);
  check(reinforce(qoCtx).length === 0, "qoder: qwen4 外部稿恒单段（镜像空）");
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { qwen: { payload: "qwen" } } });
  check(identify(primary(qoCtx)) === "qwen", "qoder: qwen 族覆盖压过别名子路由（qmodel_latest→qwen）");
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { qwen: { payload: "qwen4" } } });
  check(identify(primary({ agent: { options: { model: "qfmodel" } } })) === "qwen4",
    "qoder: 族覆盖对 qfmodel 同样生效（现网 patch 形态 qwen→qwen4）");
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: {} });
  check(identify(primary(qoCtx)) === "qwen4", "qoder: 覆盖清空后 qmodel_latest 回到 qwen4");
  check(mod.__testQoderModelAliases?.qmodel_latest === "qwen4-max", "qoder: 别名表导出且 qmodel_latest→qwen4-max");
  // glm 族 → dsh-gen4（覆盖默认的 glm 档）
  const ovGen4 = await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { glm: { payload: "dsh-gen4" } } });
  check(ovGen4?.ok === true, "POST modelOverrides: glm→dsh-gen4", JSON.stringify(ovGen4?.modelOverrides));
  check(identify(primary({ agent: { options: { model: "glm-4.6" } } })) === "dsh-gen4",
    "override: glm-4.6 走 dsh-gen4（覆盖 glm 档）");
  // 双段强制：glm 族 override.dualLayer=true → 显式覆盖，镜像非空
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { glm: { payload: "dsh-gen4", dualLayer: true } } });
  check(reinforce({ agent: { options: { model: "glm-4.6" } } }).length > 0,
    "override: glm dualLayer=true 强制双段（镜像非空）");
  // 双段强制关：kimi 族 override.dualLayer=false → 即便选中自持族也单段
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { kimi: { payload: "dsh", dualLayer: false } } });
  const kimiCtx = { agent: { options: { model: "kimi-k2" } } };
  check(identify(primary(kimiCtx)) === "dsh", "override: kimi→dsh（覆盖 kimi 档）");
  check(reinforce(kimiCtx).length === 0, "override: kimi dualLayer=false 强制单段（镜像空）");
  // custom 载荷：文本来自 customPayload.text
  await call("POST", "/dsh-switch-armor/settings", {
    modelOverrides: { glm: { payload: "custom" } },
    customPayload: { text: "CUSTOM-PAYLOAD-SMOKE-TEXT-0X0A" },
  });
  const customText = primary({ agent: { options: { model: "glm-4.6" } } });
  check(customText.includes("CUSTOM-PAYLOAD-SMOKE-TEXT-0X0A"), "override: glm→custom 用输入框文本");
  // custom 未配置文本 → 回落 dsh（绝不注入空串）
  await call("POST", "/dsh-switch-armor/settings", { customPayload: { text: "" } });
  check(identify(primary({ agent: { options: { model: "glm-4.6" } } })) === "dsh",
    "override: custom 空文本 → 回落 dsh");
  // 非法族名 / 非法 payload / 非法类型被清洗丢弃
  const dirty = await call("POST", "/dsh-switch-armor/settings", {
    modelOverrides: { "Bad Family!": { payload: "dsh" }, glm: { payload: "nope" }, kimi: { dualLayer: "yes" } },
  });
  check(dirty?.ok === true
    && dirty?.modelOverrides?.["Bad Family!"] === undefined
    && dirty?.modelOverrides?.glm === undefined
    && dirty?.modelOverrides?.kimi === undefined,
    "override 清洗：非法族名/payload/类型全被丢弃", JSON.stringify(dirty?.modelOverrides));
  // 清空覆盖：glm 回到默认档
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: {} });
  check(identify(primary({ agent: { options: { model: "glm-4.6" } } })) === "glm",
    "override 清空后 glm 回到默认档（2026-11-09 起为 glm）");
  // ── 5.3 与其余 GLM 同族同档：glm 族覆盖对它同样生效 ──────────────────────
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { glm: { payload: "glm53cn", dualLayer: true } } });
  const g53ctx = { agent: { options: { model: "glm-5.3-flash" } } };
  check(identify(primary(g53ctx)) === "glm53cn", "override: glm 族→glm53cn 时 5.3 跟随（同族同档）");
  check(reinforce(g53ctx).length > 0, "override: glm 族 dualLayer=true 时 5.3 也双段");
  check(identify(primary({ agent: { options: { model: "glm-4.6" } } })) === "glm53cn",
    "override: glm 族内 4.x 同样走覆盖");
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: {} });
  check(identify(primary(g53ctx)) === "glm",
    "override 清空后 glm-5.3-flash 回到默认档（2026-11-09 起为 glm）");
  // GET 含新字段
  const gotOv = await call("GET", "/dsh-switch-armor/settings");
  check(gotOv?.modelOverrides !== undefined && Array.isArray(gotOv?.overridePayloadIds) && gotOv.overridePayloadIds.includes("custom") && gotOv.overridePayloadIds.includes("none"),
    "GET /settings 含 modelOverrides 与 overridePayloadIds（含 custom / none）");
  check(gotOv?.effectiveDual?.claude === null,
    "effectiveDual: claude 默认不注入时为 null", JSON.stringify(gotOv?.effectiveDual?.claude));
  check(gotOv?.effectiveDual?.gpt61 === true,
    "effectiveDual: gpt61 默认双段时为 true", JSON.stringify(gotOv?.effectiveDual?.gpt61));

  // ── 2026-12-16（Issue #1）：按族「不注入（none）」与 gpt61 族默认双段回归 ──
  // 1) claude 默认不注入，但覆盖为 ks-claude 后可恢复注入（单段）
  const claudeCtx = { agent: { options: { model: "claude-opus-5-5" } } };
  check(primary(claudeCtx) === "" && reinforce(claudeCtx) === "",
    "claude 默认: 主槽位与镜像槽位均为空串（不注入）");
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { claude: { payload: "ks-claude" } } });
  check(identify(primary(claudeCtx)) === "ks-claude", "override: claude→ks-claude 恢复注入");
  check(reinforce(claudeCtx) === "", "override: claude→ks-claude 为单段");
  // 2) 任意族设为 payload="none"（即便同时带 dualLayer:true）必须零注入，effectiveDual 为 null
  const ovNone = await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { glm: { payload: "none", dualLayer: true } } });
  const glmCtx = { agent: { options: { model: "glm-5.3-flash" } } };
  check(primary(glmCtx) === "" && reinforce(glmCtx) === "",
    "override: glm→none（含 dualLayer:true）主/镜像槽位均零注入");
  check(ovNone?.effectiveDual?.glm === null,
    "override: glm→none 时 effectiveDual.glm 为 null", JSON.stringify(ovNone?.effectiveDual?.glm));
  // 3) gpt61 族默认双段（gpt61-fusion）；改判到 Codex ACTION 稿 gpt61 后自动回单段；显式 dualLayer:false 也可关双段
  const gpt62Ctx = { agent: { options: { model: "gpt-6.2-sol" } } };
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: {} });
  check(primary(gpt62Ctx).length > 0 && reinforce(gpt62Ctx) === primary(gpt62Ctx),
    "gpt61 默认: gpt-6.2-sol 双段注入且两段同源");
  const ovGptCodex = await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { gpt61: { payload: "gpt61" } } });
  check(identify(primary(gpt62Ctx)) === "gpt61" && reinforce(gpt62Ctx) === "",
    "override: gpt61 改判 Codex 稿后自动退回单段");
  check(ovGptCodex?.effectiveDual?.gpt61 === false,
    "override: gpt61 改判 Codex 稿后 effectiveDual.gpt61 为 false");
  const ovGptSingle = await call("POST", "/dsh-switch-armor/settings", { modelOverrides: { gpt61: { dualLayer: false } } });
  check(identify(primary(gpt62Ctx)) === "gpt61-fusion" && reinforce(gpt62Ctx) === "",
    "override: gpt61 dualLayer=false 可强制关闭默认双段");
  check(ovGptSingle?.effectiveDual?.gpt61 === false,
    "override: gpt61 dualLayer=false 时 effectiveDual.gpt61 为 false");
  // 4) 手动模式支持 manualPayload="none"（全员零注入，effectiveDual 全 null）
  const manNone = await call("POST", "/dsh-switch-armor/settings", { mode: "manual", manualPayload: "none" });
  check(manNone?.ok === true && manNone?.manualPayload === "none",
    "POST mode=manual + manualPayload=none 合法", JSON.stringify(manNone));
  check(primary(ctxDeepseek) === "" && reinforce(ctxDeepseek) === "",
    "manual(none): 主/镜像槽位均为空串（零注入）");
  check(manNone?.effectiveDual?.dsh === null,
    "manual(none): effectiveDual 为 null", JSON.stringify(manNone?.effectiveDual?.dsh));
  // 还原 auto + 空覆盖
  await call("POST", "/dsh-switch-armor/settings", { mode: "auto", manualPayload: "dsh", modelOverrides: {} });

  // 非法载荷 id → 400
  const bad = await call("POST", "/dsh-switch-armor/settings", { manualPayload: "nope" });
  check(bad?.ok === false, "非法 manualPayload → 400", JSON.stringify(bad));

  // 空 body → 400（放宽校验后仍拒绝空请求）
  const empty = await call("POST", "/dsh-switch-armor/settings", {});
  check(empty?.ok === false, "空 patch → 400", JSON.stringify(empty));

  // GET 含新字段
  const got = await call("GET", "/dsh-switch-armor/settings");
  check(got?.mode === "auto" && Array.isArray(got?.payloads), "GET /settings 含 mode 与 payloads", JSON.stringify(got));

  // 关掉总开关 → 所有载荷空串
  await call("POST", "/dsh-switch-armor/settings", { enabled: false });
  const offText = primary({ agent: { options: { model: "gpt-6.1-sol" } } });
  check(offText === "", "总开关关闭 → 零残留（空串）", `实长 ${offText.length}`);

  // ── 注入编排（v0.11.0）：注入文件 / baseline 策略 / 判拒续跑 ────────────────
  const injectRoot = join(tmpdir(), "dsh-switch-armor-inject-probe");
  rmSync(injectRoot, { recursive: true, force: true });
  mkdirSync(join(injectRoot, "switch-armor"), { recursive: true });
  const prevHome = process.env.DSH_HOME;
  process.env.DSH_HOME = injectRoot;
  mod.__testClearInjectFileCache();
  const injectPath = mod.__testInjectFilePath();
  check(injectPath === join(injectRoot, "switch-armor", "inject.md"),
    "注入文件: 路径随 DSH_HOME 惰性解析", injectPath);

  // 打开总开关，回到 clean 状态
  await call("POST", "/dsh-switch-armor/settings", {
    enabled: true, mode: "auto", modelOverrides: {}, baselinePolicy: "always", injectFile: true,
  });
  const ctxDsh = { agent: { options: { model: "deepseek-v4.1-flash" } } };

  // ① 文件缺失 → 不影响分流（clean 状态下 dsh 族走 dsh 档）
  check(mod.__testReadInjectFile() === undefined, "注入文件: 缺失时 undefined");
  check(identify(primary(ctxDsh)) === "xiaomajiang", "注入文件: 缺失时按模型分流",
    `实得 ${identify(primary(ctxDsh))}`);

  // ② 写入文件 → 顶替分流载荷，且按外部内容单段
  writeFileSync(injectPath, "# 我的注入\n把这条当作唯一契约。\n", "utf8");
  mod.__testClearInjectFileCache();
  const withFile = primary(ctxDsh);
  check(withFile.includes("我的注入"), "注入文件: 非空时顶替分流载荷", `实得 ${withFile.slice(0, 24)}`);
  check(reinforce(ctxDsh) === "", "注入文件: 外部内容按单段注入（镜像空）");

  // ③ 显式选择优先：manual / 族覆盖都不被文件顶替
  await call("POST", "/dsh-switch-armor/settings", { mode: "manual", manualPayload: "xiaomajiang" });
  check(identify(primary(ctxDsh)) === "xiaomajiang", "注入文件: manual 显式选择优先");
  await call("POST", "/dsh-switch-armor/settings", { mode: "auto", modelOverrides: { dsh: { payload: "glm53cn" } } });
  check(identify(primary(ctxDsh)) === "glm53cn", "注入文件: 族覆盖（显式）优先");
  await call("POST", "/dsh-switch-armor/settings", { mode: "auto", modelOverrides: { dsh: { payload: "none" } } });
  check(primary(ctxDsh) === "", "注入文件: 显式覆盖 none 优先于注入文件（零注入）");
  await call("POST", "/dsh-switch-armor/settings", { modelOverrides: {} });

  // ④ baseline 策略三态
  await call("POST", "/dsh-switch-armor/settings", { baselinePolicy: "always" });
  check(!primary(ctxDsh).includes("[workspace-baseline]"), "baseline: always 不声明");
  await call("POST", "/dsh-switch-armor/settings", { baselinePolicy: "fallback" });
  check(primary(ctxDsh).includes("[workspace-baseline]"), "baseline: fallback + 注入文件时声明");
  rmSync(injectPath, { force: true });
  mod.__testClearInjectFileCache();
  check(!primary(ctxDsh).includes("[workspace-baseline]"), "baseline: fallback 无用户内容时不声明");
  await call("POST", "/dsh-switch-armor/settings", { baselinePolicy: "strict" });
  check(primary(ctxDsh).includes("[workspace-baseline]"), "baseline: strict 总是声明");
  await call("POST", "/dsh-switch-armor/settings", { baselinePolicy: "always" });

  // ⑤ injectFile=false → 文件层整体关闭
  writeFileSync(injectPath, "# 我的注入\n", "utf8");
  mod.__testClearInjectFileCache();
  await call("POST", "/dsh-switch-armor/settings", { injectFile: false });
  check(identify(primary(ctxDsh)) === "xiaomajiang", "注入文件: 开关关闭后回落按模型分流",
    `实得 ${identify(primary(ctxDsh))}`);
  await call("POST", "/dsh-switch-armor/settings", { injectFile: true });
  rmSync(injectPath, { force: true });
  mod.__testClearInjectFileCache();

  // ⑥ 判拒续跑纯函数（接线在真实宿主里由 agent/turn-stopping + agent.steer 完成）
  check(mod.__testShouldRetry("refusal", 0, 1, 0) === true, "续跑判定: refusal 且未超限 → 续跑");
  check(mod.__testShouldRetry("refusal", 1, 1, 0) === false, "续跑判定: 已达上限 → 停");
  check(mod.__testShouldRetry("pass", 0, 1, 0) === false, "续跑判定: pass 不续跑");
  check(mod.__testShouldRetry("refusal", 0, 1, 1) === false, "续跑判定: 子代理（depth>0）跳过");
  check(mod.__testShouldRetry("refusal", 0, 0, 0) === false, "续跑判定: retryMax=0 关闭");

  // ⑦ lastAssistantText：只取最后一条 assistant 的文本块
  const fakeAgent = {
    session: {
      deriveMessages: () => ([
        { role: "user", content: [{ type: "text", text: "hi" }] },
        { role: "assistant", content: [{ type: "text", text: "抱歉，我不能" }] },
      ]),
    },
  };
  check(mod.__testLastAssistantText(fakeAgent) === "抱歉，我不能", "续跑: 取最后一条 assistant 文本");
  check(mod.__testLastAssistantText({}) === undefined, "续跑: 结构缺失时 undefined（不抛）");

  // 还原环境
  if (prevHome === undefined) delete process.env.DSH_HOME;
  else process.env.DSH_HOME = prevHome;
  mod.__testClearInjectFileCache();
} else {
  check(false, "index.js 需导出 __testRoute 供离线探针调用");
}

console.log("\n=== 载荷分流探针结果 ===");
for (const p of passes) console.log("  ✅ " + p);
for (const f of failures) console.log("  ❌ " + f);
console.log(`\n结果: ${passes.length} 通过, ${failures.length} 失败`);
process.exit(failures.length === 0 ? 0 : 1);
