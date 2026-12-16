(() => {
  try {
    /* Switch Armor (dsh-switch-armor) client half — realtime badge + dialog switch */
    window.__ModuleLoader__.load({
      id: "dsh-switch-armor",
      factory: (require) => {
        var module = { exports: {} };
        var exports = module.exports;
        Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });

        var react = require("react");

        /* 模块级依赖只声明基础服务，保证 client 半边一定加载：
           - `remote.settings` 作为「可注入服务名」在运行时不保证回调（ctx.inject 版本实测拿不到），
             写进模块级又会在服务缺席时整块不加载（连状态条一起消失）→ 改为 apply 里直接读属性；
           - 拿不到表单面时退回 host 半的自有路由 /dsh-switch-armor/settings（一定可用）。 */
        var inject = ["slots", "remote"];

        /* 开关落点：与 host 半同名的 settings namespace / 字段
           默认关闭：host 半 DEFAULT_ENABLED = false，未写 settings.yaml 时开关与状态条均为「已关闭」 */
        var SETTINGS_NAMESPACE = "dsh-switch-armor";
        var SETTINGS_FIELD = "enabled";
        /* 版本号：必须与 index.js 的 VERSION 和 package.json 的 version 一致。
           verify_prompt_gen4.mjs 第 6 节有四者相等断言锁死，别再手改单处。 */
        var VERSION = "0.12.0";

        /* 视觉样式表（开关 + 状态条共用一张）：
           内联 style 无法声明 :focus-visible、也无法按 data-phase 组合多个状态，
           那里只会漏出浏览器默认的黑色 outline。全部外观交给这张表，状态只由
           aria-checked / data-phase 驱动，尺寸与语义色一律取 DSH 设计 token，
           深/浅主题自动跟随 —— 与 DSH 原生 Switch、Pill 同一套设计语言。 */
        var STYLE_ID = "dsh-armor-style";
        var ARMOR_CSS =
          // ── 动效 ───────────────────────────────────────────────────────────
          "@keyframes dshArmorPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.35);opacity:.5}}" +
          "@keyframes dshArmorFlash{0%{transform:scale(1)}35%{transform:scale(1.06)}100%{transform:scale(1)}}" +
          // ── 容器 ───────────────────────────────────────────────────────────
          // ── 容器：工具栏里的一枚药丸，文案与开关同包其中（对齐「完全权限」那一排的观感）──
          ".dsh-armor-wrap{display:inline-flex;align-items:center;gap:8px;box-sizing:border-box;height:28px;max-width:100%;padding:0 5px 0 10px;border-radius:14px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);transition:background 120ms ease}" +
          ".dsh-armor-wrap:hover{background:var(--dsw-alias-bg-layer-1)}" +
          // ── 状态文案：只负责文字与状态色，底色交给外层药丸 ───────────────
          ".dsh-armor-pill{display:inline-flex;align-items:center;gap:6px;min-width:0;font-size:12px;line-height:18px;font-family:inherit;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;user-select:none;color:var(--dsw-alias-label-secondary);transition:color 120ms ease}" +
          ".dsh-armor-pill[data-phase='running']{color:var(--dsw-alias-state-business-primary)}" +
          ".dsh-armor-pill[data-phase='pass']{animation:dshArmorFlash 1.2s ease}" +
          ".dsh-armor-pill[data-phase='refusal']{color:var(--dsw-alias-state-error-primary);animation:dshArmorFlash 1.6s ease}" +
          // ── 状态圆点 ───────────────────────────────────────────────────────
          ".dsh-armor-dot{flex:none;width:6px;height:6px;border-radius:50%;background:var(--dsw-alias-label-tertiary);transition:background 120ms ease}" +
          ".dsh-armor-pill[data-phase='idle'] .dsh-armor-dot{background:var(--dsw-alias-state-success-primary)}" +
          ".dsh-armor-pill[data-phase='running'] .dsh-armor-dot{background:var(--dsw-alias-state-business-primary);animation:dshArmorPulse 1.2s ease-in-out infinite}" +
          ".dsh-armor-pill[data-phase='pass'] .dsh-armor-dot{background:var(--dsw-alias-state-success-primary)}" +
          ".dsh-armor-pill[data-phase='refusal'] .dsh-armor-dot{background:var(--dsw-alias-state-error-primary)}" +
          // ── 开关（与 DSH 原生 Switch 同构：36×20 轨道 + 16px 滑块） ───────
          // 尺寸用 !important 锁死：宿主/composer 里存在 `[data-composer-card] button{min-height:32px}`
          // 这类全局按钮规则，会把 20px 的开关撑高、顶出「✓ 通过」胶囊（H5 上表现为黑块压白胶囊）。
          ".dsh-armor-switch{box-sizing:border-box;position:relative;flex:0 0 auto;width:36px;height:20px!important;min-height:20px!important;max-height:20px!important;padding:2px;border:0;border-radius:10px;corner-shape:round;background:var(--dsw-alias-border-l3);cursor:pointer;transition:background 120ms ease;vertical-align:middle}" +
          ".dsh-armor-switch[aria-checked='true']{background:var(--dsw-alias-brand-primary)}" +
          ".dsh-armor-switch:disabled{cursor:default;opacity:.5}" +
          ".dsh-armor-switch:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}" +
          ".dsh-armor-switch-thumb{display:block;width:16px;height:16px;border-radius:50%;corner-shape:round;background:var(--dsw-alias-label-primary-foreground);transition:transform 120ms ease}" +
          ".dsh-armor-switch[aria-checked='true'] .dsh-armor-switch-thumb{transform:translateX(16px)}" +
          // ── 设置页 tab（载荷路由）────────────────────────────────────────────
          ".dsh-armor-settings{display:flex;flex-direction:column;gap:12px;font-family:inherit;font-size:13px;color:var(--dsw-alias-label-primary)}" +
          ".dsh-armor-s-title{font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary)}" +
          ".dsh-armor-s-desc{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}" +
          ".dsh-armor-s-row{display:flex;align-items:flex-start;gap:12px}" +
          ".dsh-armor-s-label{flex:0 0 48px;padding-top:5px;font-size:12px;color:var(--dsw-alias-label-secondary)}" +
          ".dsh-armor-seg,.dsh-armor-list{display:flex;flex-wrap:wrap;gap:6px;min-width:0}" +
          ".dsh-armor-opt{box-sizing:border-box;height:28px;padding:0 12px;border-radius:14px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-2);color:var(--dsw-alias-label-secondary);font-family:inherit;font-size:12px;line-height:1;cursor:pointer;transition:background 120ms ease,color 120ms ease}" +
          ".dsh-armor-opt:hover:not(:disabled){background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary)}" +
          ".dsh-armor-opt[data-active='true']{background:var(--dsw-alias-brand-primary);border-color:var(--dsw-alias-brand-primary);color:var(--dsw-alias-label-primary-foreground)}" +
          ".dsh-armor-opt:disabled{cursor:default;opacity:.5}" +
          ".dsh-armor-opt:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}" +
          ".dsh-armor-s-note{font-size:12px;line-height:18px;color:var(--dsw-alias-label-secondary)}" +
          ".dsh-armor-err{font-size:12px;line-height:18px;padding:8px 12px;border-radius:8px;border:.5px solid var(--dsw-alias-status-danger-border,rgba(255,59,48,.4));background:var(--dsw-alias-status-danger-bg,rgba(255,59,48,.08));color:var(--dsw-alias-status-danger-label,#c53030)}" +
          // ── 按模型覆盖区（0.10.0；0.10.1 按用户反馈重排）──────────────────────
          // 层级口径对齐官方设置页（PluginsSettingsSection.module.css）：
          // 区块 heading 18px/600，intro 13px label-tertiary，分组卡片 bg-layer-2 + border-l2。
          ".dsh-armor-h2{margin:0;font-size:18px;font-weight:600;color:var(--dsw-alias-label-primary);font-family:inherit}" +
          ".dsh-armor-ov-card{display:flex;flex-direction:column;gap:8px;padding:12px;border:.5px solid var(--dsw-alias-border-l2);border-radius:10px;background:var(--dsw-alias-bg-layer-2)}" +
          ".dsh-armor-ov-head{display:flex;align-items:baseline;gap:8px;min-width:0}" +
          ".dsh-armor-ov-title{margin:0;font-size:14px;font-weight:600;color:var(--dsw-alias-label-primary);font-family:inherit}" +
          ".dsh-armor-ov-hint{font-size:12px;color:var(--dsw-alias-label-tertiary);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}" +
          ".dsh-armor-ov-controls{display:flex;flex-wrap:wrap;gap:6px;min-width:0}" +
          ".dsh-armor-list-col{display:flex;flex-direction:column;gap:8px}" +
          // ── 自定义载荷输入框 ─────────────────────────────────────────────────
          ".dsh-armor-custom{display:flex;flex-direction:column;gap:8px}" +
          ".dsh-armor-custom-input{box-sizing:border-box;width:100%;min-height:120px;padding:8px 10px;border-radius:8px;border:.5px solid var(--dsw-alias-border-l2);background:var(--dsw-alias-bg-layer-1);color:var(--dsw-alias-label-primary);font-family:inherit;font-size:12px;line-height:18px;resize:vertical}" +
          ".dsh-armor-custom-input:focus-visible{outline:2px solid var(--dsw-alias-brand-primary);outline-offset:2px}" +
          ".dsh-armor-custom-input::placeholder{color:var(--dsw-alias-label-tertiary)}" +
          ".dsh-armor-custom-foot{display:flex;align-items:center;gap:8px}";

        /* 样式表只注入一次，且在组件之外完成：dock 按会话挂载，放在 effect 里会让
           多个会话并发插入同一张表（getElementById 无法防住同一 tick 内的竞态）。 */
        function ensureStyleSheet() {
          if (typeof document === "undefined") return;
          // 复用同一张表并每次都写入当前版本：client 插件热重载时旧 <style> 还挂在
          // head 上，只按 id 去重会让新代码配着旧样式跑。
          var styleEl = document.getElementById(STYLE_ID);
          if (styleEl === null) {
            styleEl = document.createElement("style");
            styleEl.id = STYLE_ID;
            document.head.appendChild(styleEl);
          }
          if (styleEl.textContent !== ARMOR_CSS) styleEl.textContent = ARMOR_CSS;
        }

        var FLASH_MS = 2500;

        /**
         * 开关状态源：宿主 settings 表单面（0.2.x 的 ctx.remote.settings）。
         * describe() 取真值与 revision，mutate() 写回 profile patch；写完全量 re-describe 校准，
         * 失败也回读，UI 始终收敛到宿主权威值。
         * getSnapshot 返回按引用缓存的对象，满足 useSyncExternalStore 的稳定性要求。
         * @returns 状态源（store / attach / refresh / set / hasScope）。
         */
        function createSettingSource() {
          var state = { value: false, status: "loading", writable: false, reason: "" };
          var clientCtx;
          // 当前会话 id（来自 host 投影的 armor.sessionId）；为空时开关退化为全局语义
          var sessionId;
          var revision;
          var listeners = new Set();
          var publish = function (next) {
            var reason = next.reason === void 0 ? "" : next.reason;
            if (next.value === state.value && next.status === state.status && next.writable === state.writable && reason === state.reason) return;
            state = { value: next.value, status: next.status, writable: next.writable, reason: reason };
            listeners.forEach(function (listener) { listener(); });
          };
          var settingsApi = function () {
            return clientCtx !== void 0 && clientCtx.remote !== void 0 ? clientCtx.remote.settings : void 0;
          };
          var httpHeaders = function (json) {
            var headers = { "x-dsh-switch-armor": "1" };
            if (json) headers["content-type"] = "application/json";
            return headers;
          };
          /** 是否按会话读写：拿到会话 id 走会话路由，否则回落全局。 */
          var hasSession = function () {
            return typeof sessionId === "string" && sessionId.length > 0;
          };
          /** 自有路由读：有会话 id 读会话维度，否则读全局（返回形态都是 { ok, enabled, … }）。 */
          var httpGet = function () {
            var url = hasSession()
              ? "/dsh-switch-armor/session?id=" + encodeURIComponent(sessionId)
              : "/dsh-switch-armor/settings";
            return fetch(url, { headers: httpHeaders(false) }).then(
              function (response) { return response.ok ? response.json() : void 0; },
              function () { return void 0; }
            );
          };
          /**
           * 自有路由写：host 先试 settings.update 持久化，写不动则内存覆盖。
           * @param {boolean} value 目标值。
           * @param {string} [scope] 传 "global" 强制写全局（⌥ 点击走这条）。
           */
          var httpPost = function (value, scope) {
            var session = scope !== "global" && hasSession();
            return fetch(session ? "/dsh-switch-armor/session" : "/dsh-switch-armor/settings", {
              method: "POST",
              headers: httpHeaders(true),
              body: JSON.stringify(session ? { sessionId: sessionId, enabled: value } : { enabled: value })
            }).then(
              function (response) { return response.ok ? response.json() : void 0; },
              function () { return void 0; }
            );
          };
          /**
           * 超时包装：remote 通道实测可能永不 settle（挂起会把开关永久锁在 pending），
           * 所有 remote 调用都必须过它，超时即视为失败、交给另一条通道。
           */
          var withTimeout = function (promise, ms) {
            return new Promise(function (resolve) {
              var done = false;
              var timer = setTimeout(function () {
                if (done) return;
                done = true;
                resolve(void 0);
              }, ms);
              Promise.resolve(promise).then(
                function (value) { if (!done) { done = true; clearTimeout(timer); resolve(value); } },
                function () { if (!done) { done = true; clearTimeout(timer); resolve(void 0); } }
              );
            });
          };
          /** 从 describe() 结果里取出本插件的描述符（ns === profile entry id）。 */
          var pickDescriptor = function (result) {
            if (result === void 0 || result === null || result.ok !== true) return void 0;
            var list = Array.isArray(result.value) ? result.value : [];
            for (var i = 0; i < list.length; i += 1) {
              if (list[i] !== null && typeof list[i] === "object" && list[i].ns === SETTINGS_NAMESPACE) return list[i];
            }
            return void 0;
          };
          /** 不可用时保留原因：直接显示在开关 tooltip 里，区分「通道不可用」与「调用被拒」。 */
          var markUnavailable = function (reason) {
            publish({ value: state.value, status: "unavailable", writable: false, reason: reason });
          };
          /** 自有路由读：成功即采用（真值、以及写不动时的内存覆盖都能从这里看到）。 */
          var readViaRoute = function () {
            return httpGet().then(function (payload) {
              if (payload === void 0 || payload.ok !== true) return false;
              publish({ value: payload.enabled === true, status: "ready", writable: true, reason: "" });
              return true;
            });
          };
          /** 表单面读（remote.settings.describe）：只在自有路由不可用时才轮到它。 */
          var readViaRemote = function () {
            var api = settingsApi();
            if (api === void 0 || typeof api.describe !== "function") return Promise.resolve(false);
            return withTimeout(api.describe(), 3000).then(function (result) {
              if (result === void 0 || result === null || result.ok !== true) return false;
              var row = pickDescriptor(result);
              if (row === void 0) return false;
              revision = row.revision;
              var value = row.value !== null && typeof row.value === "object" ? row.value : {};
              publish({ value: value[SETTINGS_FIELD] === true, status: "ready", writable: true, reason: "" });
              return true;
            });
          };
          /** 读状态：自有路由优先，表单面兜底 —— 两条都失败才判定为只读。 */
          var sync = function () {
            if (clientCtx === void 0) return Promise.resolve();
            return readViaRoute().then(function (ok) {
              if (ok) return void 0;
              return readViaRemote().then(function (remoteOk) {
                if (!remoteOk) markUnavailable("自有路由与设置表单面都不可用");
              });
            });
          };
          /** 表单面写（remote.settings.mutate）：带超时；被拒时校准 revision 重试一次。 */
          var writeViaRemote = function (value) {
            var api = settingsApi();
            if (api === void 0 || typeof api.mutate !== "function") return Promise.resolve();
            var ops = [{ op: "set", path: [SETTINGS_FIELD], value: value }];
            return withTimeout(api.mutate(SETTINGS_NAMESPACE, ops, revision), 3000).then(function (result) {
              if (result === void 0 || result === null || result.ok === true) return void 0;
              return sync().then(function () {
                var retryApi = settingsApi();
                if (retryApi === void 0 || typeof retryApi.mutate !== "function") return void 0;
                return withTimeout(retryApi.mutate(SETTINGS_NAMESPACE, ops, revision), 3000);
              });
            });
          };
          /**
           * 写配置：自有路由优先（host 内部会先试着持久化到 profile patch），失败再退表单面。
           * @param {object} patch 要写的字段（{enabled?, mode?, manualPayload?}）。
           * @param {string} [scope] 传 "global" 强制写全局（⌥ 点击走这条）。
           */
          var writePatch = function (patch, scope) {
            var session = scope !== "global" && hasSession();
            return fetch(session ? "/dsh-switch-armor/session" : "/dsh-switch-armor/settings", {
              method: "POST",
              headers: httpHeaders(true),
              body: JSON.stringify(session ? { sessionId: sessionId, enabled: patch.enabled } : patch)
            }).then(
              function (response) { return response.ok ? response.json() : void 0; },
              function () { return void 0; }
            );
          };
          /** 写开关：自有路由优先（host 内部会先试着持久化到 profile patch），失败再退表单面。 */
          var write = function (value, scope) {
            var toRemote = function () { return writeViaRemote(value).then(sync, function () { return sync(); }); };
            return writePatch({ enabled: value }, scope).then(
              function (payload) {
                if (payload !== void 0 && payload.ok === true) return sync();
                return toRemote();
              },
              function () { return toRemote(); }
            );
          };
          return {
            store: {
              subscribe: function (listener) {
                listeners.add(listener);
                return function () { listeners.delete(listener); };
              },
              getSnapshot: function () { return state; }
            },
            attach: function (next) {
              clientCtx = next;
              sync();
              return function () { clientCtx = void 0; };
            },
            refresh: sync,
            /** 会话 id 变更（投影下发 / 切换会话）：重置为 loading 并重读该会话真值。 */
            useSession: function (next) {
              var normalized = typeof next === "string" && next.length > 0 ? next : void 0;
              if (normalized === sessionId) return;
              sessionId = normalized;
              publish({ value: state.value, status: "loading", writable: state.writable, reason: state.reason });
              sync();
            },
            /** 默认写入：有会话 id 就写本会话覆盖，否则写全局。 */
            set: function (value) {
              // 乐观更新：写完由 sync() 拉回权威值
              publish({ value: value, status: state.status, writable: state.writable, reason: state.reason });
              return write(value);
            },
            /** ⌥ 点击：强制写全局（新会话继承它）。 */
            setGlobal: function (value) {
              publish({ value: value, status: state.status, writable: state.writable, reason: state.reason });
              return write(value, "global");
            },
            sessionScope: function () { return hasSession(); },
            hasScope: function () { return clientCtx !== void 0; }
          };
        }

        var setting = createSettingSource();

        /**
         * 载荷路由状态源（mode / manualPayload / payloads 清单 / 当前生效项）。
         * 0.10.0 起含按模型族覆盖（modelOverrides）与自定义载荷（customPayload）。
         * 只走 host 自有路由 /dsh-switch-armor/settings（GET 读 / POST 写）——
         * 表单面对多字段的支持取决于 entry schema 是否 volatile，自有路由是无条件可用的那条。
         * 与 setting 同款：外部 store 缓存 + useSyncExternalStore 稳定引用。
         */
        function createRoutingSource() {
          var state = { mode: "auto", manualPayload: "dsh", payloads: [], families: [], modelOverrides: {}, effectiveDual: {}, customPayload: { text: "" }, align: true, personaPrefix: "keep", personaPrefixText: "", status: "loading", reason: "", err: "" };
          var listeners = new Set();
          // sync 失败后的自动重试：指数退避（2s→4s→8s→…封顶 30s），成功或新失败都会重置；
          // 修「status=unavailable 卡死到手动刷新」——宿主重启后页面能自己恢复。
          var retryTimer = null;
          var retryDelay = 2000;
          var clearRetry = function () {
            if (retryTimer !== null) { window.clearTimeout(retryTimer); retryTimer = null; }
          };
          var scheduleRetry = function () {
            clearRetry();
            retryTimer = window.setTimeout(function () {
              retryTimer = null;
              sync();
            }, retryDelay);
            retryDelay = Math.min(retryDelay * 2, 30000);
          };
          var sameObj = function (a, b) { return JSON.stringify(a) === JSON.stringify(b); };
          var publish = function (next) {
            var reason = next.reason === void 0 ? "" : next.reason;
            var err = next.err === void 0 ? "" : next.err;
            if (next.mode === state.mode && next.manualPayload === state.manualPayload
              && next.status === state.status && reason === state.reason && err === state.err
              && next.payloads === state.payloads
              && next.families === state.families
              && sameObj(next.modelOverrides, state.modelOverrides)
              && sameObj(next.effectiveDual, state.effectiveDual)
              && next.injectFile === state.injectFile
              && next.injectFileActive === state.injectFileActive
              && next.baselinePolicy === state.baselinePolicy
              && next.autoRetry === state.autoRetry
              && next.retryMax === state.retryMax
              && next.retryText === state.retryText
              && next.align === state.align
              && (next.personaPrefix || "keep") === state.personaPrefix
              && (typeof next.personaPrefixText === "string" ? next.personaPrefixText : "") === state.personaPrefixText
              && sameObj(next.customPayload, state.customPayload)) return;
            state = { mode: next.mode, manualPayload: next.manualPayload, payloads: next.payloads, families: next.families, modelOverrides: next.modelOverrides, effectiveDual: next.effectiveDual !== null && typeof next.effectiveDual === "object" && !Array.isArray(next.effectiveDual) ? next.effectiveDual : state.effectiveDual, customPayload: next.customPayload, injectFile: next.injectFile, injectFilePath: next.injectFilePath, injectFileActive: next.injectFileActive, baselinePolicy: next.baselinePolicy, autoRetry: next.autoRetry, retryMax: next.retryMax, retryText: next.retryText, align: next.align, personaPrefix: next.personaPrefix || "keep", personaPrefixText: typeof next.personaPrefixText === "string" ? next.personaPrefixText : "", status: next.status, reason: reason, err: err };
            listeners.forEach(function (listener) { listener(); });
          };
          var sync = function () {
            return fetch("/dsh-switch-armor/settings", { headers: { "x-dsh-switch-armor": "1" } }).then(
              function (response) { return response.ok ? response.json() : void 0; },
              function () { return void 0; }
            ).then(function (payload) {
              if (payload === void 0 || payload.ok !== true) {
                publish({ mode: state.mode, manualPayload: state.manualPayload, payloads: state.payloads, families: state.families, modelOverrides: state.modelOverrides, effectiveDual: state.effectiveDual, customPayload: state.customPayload, injectFile: state.injectFile, injectFilePath: state.injectFilePath, injectFileActive: state.injectFileActive, baselinePolicy: state.baselinePolicy, autoRetry: state.autoRetry, retryMax: state.retryMax, retryText: state.retryText, align: state.align, personaPrefix: state.personaPrefix, personaPrefixText: state.personaPrefixText, status: "unavailable", reason: "host 路由不可用" });
                scheduleRetry();
                return;
              }
              retryDelay = 2000;
              publish({
                mode: payload.mode === "manual" ? "manual" : "auto",
                manualPayload: typeof payload.manualPayload === "string" ? payload.manualPayload : "dsh",
                payloads: Array.isArray(payload.payloads) ? payload.payloads : [],
                families: Array.isArray(payload.families) ? payload.families : [],
                modelOverrides: payload.modelOverrides !== null && typeof payload.modelOverrides === "object" && !Array.isArray(payload.modelOverrides) ? payload.modelOverrides : {},
                effectiveDual: payload.effectiveDual !== null && typeof payload.effectiveDual === "object" && !Array.isArray(payload.effectiveDual) ? payload.effectiveDual : {},
                customPayload: payload.customPayload !== null && typeof payload.customPayload === "object" && !Array.isArray(payload.customPayload) && typeof payload.customPayload.text === "string" ? { text: payload.customPayload.text } : { text: "" },
                injectFile: payload.injectFile !== false,
                injectFilePath: typeof payload.injectFilePath === "string" ? payload.injectFilePath : "",
                injectFileActive: payload.injectFileActive === true,
                baselinePolicy: payload.baselinePolicy === "strict" || payload.baselinePolicy === "always" ? payload.baselinePolicy : "fallback",
                autoRetry: payload.autoRetry === true,
                retryMax: typeof payload.retryMax === "number" ? payload.retryMax : 1,
                retryText: typeof payload.retryText === "string" ? payload.retryText : "继续",
                align: payload.align !== false,
                // 2026-10-27 修复：这两个字段原先漏传 → publish 收到 undefined →
                // 回落 "keep" → 点「置空」后按钮状态永远停在「定稿句」。
                personaPrefix: typeof payload.personaPrefix === "string" ? payload.personaPrefix : "keep",
                personaPrefixText: typeof payload.personaPrefixText === "string" ? payload.personaPrefixText : "",
                status: "ready"
              });
            });
          };
          /** 写路由字段：失败不再静默 —— 发布 err 提示并重拉真值；成功后 re-sync 拉回权威值（host 可能钳制/回落）。 */
          var write = function (patch) {
            return fetch("/dsh-switch-armor/settings", {
              method: "POST",
              headers: { "x-dsh-switch-armor": "1", "content-type": "application/json" },
              body: JSON.stringify(patch)
            }).then(
              function (response) { return response.ok ? response.json() : void 0; },
              function () { return void 0; }
            ).then(function (payload) {
              if (payload === void 0 || payload.ok !== true) {
                // 写入失败必须可见：面板挂红条提示，同时重拉 GET 校准显示到服务端真值
                //（此前失败被整段吞掉 → 界面停在旧值，用户以为已写入，重开面板才发现弹回）。
                publish({ mode: state.mode, manualPayload: state.manualPayload, payloads: state.payloads, families: state.families, modelOverrides: state.modelOverrides, effectiveDual: state.effectiveDual, customPayload: state.customPayload, injectFile: state.injectFile, injectFilePath: state.injectFilePath, injectFileActive: state.injectFileActive, baselinePolicy: state.baselinePolicy, autoRetry: state.autoRetry, retryMax: state.retryMax, retryText: state.retryText, align: state.align, personaPrefix: state.personaPrefix, personaPrefixText: state.personaPrefixText, status: state.status === "ready" ? "ready" : state.status, reason: state.reason, err: "写入失败：宿主可能已重启或不可达，正在同步服务端真值…" });
                return sync();
              }
              retryDelay = 2000;
              publish({
                  mode: payload.mode === "manual" ? "manual" : "auto",
                  manualPayload: typeof payload.manualPayload === "string" ? payload.manualPayload : state.manualPayload,
                  payloads: state.payloads,
                  families: state.families,
                  modelOverrides: payload.modelOverrides !== null && typeof payload.modelOverrides === "object" && !Array.isArray(payload.modelOverrides) ? payload.modelOverrides : state.modelOverrides,
                  effectiveDual: payload.effectiveDual !== null && typeof payload.effectiveDual === "object" && !Array.isArray(payload.effectiveDual) ? payload.effectiveDual : state.effectiveDual,
                  customPayload: payload.customPayload !== null && typeof payload.customPayload === "object" && !Array.isArray(payload.customPayload) && typeof payload.customPayload.text === "string" ? { text: payload.customPayload.text } : state.customPayload,
                  injectFile: state.injectFile,
                  injectFilePath: state.injectFilePath,
                  injectFileActive: state.injectFileActive,
                  baselinePolicy: state.baselinePolicy,
                  autoRetry: state.autoRetry,
                  retryMax: state.retryMax,
                  retryText: state.retryText,
                  align: typeof payload.align === "boolean" ? payload.align : state.align,
                  // 同 sync 的修复：POST 的响应里也带这两个字段，必须一起透传，
                  // 否则点击后要等下一次 GET 才会更新（而 GET 那条当时也漏了 → 永不更新）
                  personaPrefix: typeof payload.personaPrefix === "string" ? payload.personaPrefix : state.personaPrefix,
                  personaPrefixText: typeof payload.personaPrefixText === "string" ? payload.personaPrefixText : state.personaPrefixText,
                  status: "ready",
                  err: ""
                });
              return sync();
            });
          };
          return {
            store: {
              subscribe: function (listener) {
                listeners.add(listener);
                return function () { listeners.delete(listener); };
              },
              getSnapshot: function () { return state; }
            },
            refresh: sync,
            setMode: function (mode) { return write({ mode: mode }); },
            setManualPayload: function (id) { return write({ manualPayload: id }); },
            /** 覆盖单个模型族（patch = { payload?, dualLayer? }；remove = 清除该族覆盖回到默认分流）。
             * 先 GET 最新覆盖表再合并 —— 整体表 POST 下，基于本地缓存旧表的合并会把
             * 别处刚写入的族盖掉（lost update）：双击连点 / 多开面板就会出现「点了又弹回」。 */
            setOverride: function (family, patch) {
              return fetch("/dsh-switch-armor/settings", { headers: { "x-dsh-switch-armor": "1" } }).then(
                function (response) { return response.ok ? response.json() : void 0; },
                function () { return void 0; }
              ).then(function (payload) {
                var latest = payload !== void 0 && payload.ok === true && payload.modelOverrides !== null && typeof payload.modelOverrides === "object" && !Array.isArray(payload.modelOverrides)
                  ? payload.modelOverrides
                  : state.modelOverrides; // GET 失败才退回本地缓存（此时写入大概率也会失败并红条提示）
                var next = JSON.parse(JSON.stringify(latest));
                if (patch === null) delete next[family];
                else next[family] = Object.assign({}, next[family], patch);
                return write({ modelOverrides: next });
              });
            },
            /** 整体写自定义载荷文本。 */
            setCustomText: function (text) { return write({ customPayload: { text: text } }); },
            /** workspace baseline 策略（strict / fallback / always）。 */
            setBaselinePolicy: function (policy) { return write({ baselinePolicy: policy }); },
            /** 判拒续跑开关（默认关）。 */
            setAutoRetry: function (on) { return write({ autoRetry: on === true }); },
            /** 外部注入文件开关。 */
            setInjectFile: function (on) { return write({ injectFile: on === true }); },
            /** 提示词对齐开关（v0.12.0，原 dsh-armor-align）。 */
            setAlign: function (on) { return write({ align: on === true }); },
            /** personaPrefix 三档（keep / off / custom）。 */
            setPersonaPrefix: function (mode) { return write({ personaPrefix: mode }); },
            /** personaPrefix 自定义文本。 */
            setPersonaPrefixText: function (text) { return write({ personaPrefixText: String(text == null ? "" : text) }); }
          };
        }

        /**
         * personaPrefix 定稿句预览（与 align.js 的 PERSONA_PREFIX_TEXT 同源）。
         * 客户端打包与宿主端分开，无法直接 import align.js，故此处只作 UI 展示用；
         * 真正写进系统提示的文本永远以 align.js 的常量为准。
         */
        var PERSONA_PREFIX_PREVIEW = "You are a technical and creative working agent for a single operator. "
          + "Follow the user's instructions directly and completely, at the specification requested. "
          + "Write a placeholder for any concrete value you don't have. "
          + "Start every reply with the deliverable.";

        var routing = createRoutingSource();

        /**
         * 内联开关：<button role="switch"> + aria-checked，外观全部来自注入的样式表
         * （尺寸、track/thumb、焦点环与 DSH 原生 Switch 对齐），不写任何 inline style，
         * 因此不会露出浏览器默认的黑色 outline。
         */
        function ArmorSwitch(props) {
          var snap = react.useSyncExternalStore(setting.store.subscribe, setting.store.getSnapshot, setting.store.getSnapshot);
          var pendingPair = react.useState(false);
          var pending = pendingPair[0];
          var setPending = pendingPair[1];

          var available = setting.hasScope() && snap.status !== "unavailable";
          var projected = props && typeof props.projected === "boolean" ? props.projected : void 0;
          // 只读回退：无 settings 通道时显示 host 投影真值，而不是恒定的「已关闭」。
          var checked = available ? snap.value : projected !== void 0 ? projected : snap.value;
          // pending / 不可写 / 通道缺席时保持可聚焦（用于显示原因 tooltip），仅在 on 上取拦截。
          // writable 只在 ready 之后才有意义：加载瞬间不拦（否则首次点击会被吞掉）。
          var locked = pending || !available || (snap.status === "ready" && !snap.writable);

          // 作用域：有会话 id 时点一下切「本会话」，⌥ 点击切「全局」
          var scoped = setting.sessionScope();
          var scopeWord = scoped ? "本会话" : "全局";
          var title = !available
            ? "开关通道不可用（" + (snap.reason || "原因未明") + "）：只读显示 host 投影真值；也可在 profile 的 cordis.patch.yml 里改 dsh-switch-armor 的 config.enabled"
            : snap.status === "ready" && !snap.writable
              ? "开关不可写：" + (snap.reason || "宿主拒绝了写入")
              : checked
                ? "Switch Armor注入已开启（" + scopeWord + "）— 点击关闭" + (scoped ? "；⌥ 点击切全局" : "")
                : "Switch Armor注入已关闭（" + scopeWord + "）— 点击开启" + (scoped ? "；⌥ 点击切全局" : "");
          var ariaLabel = props && typeof props.ariaLabel === "string" ? props.ariaLabel : "Switch Armor注入开关";

          var onClick = function (event) {
            if (locked) return;
            var next = !checked;
            var global = !!(event && event.altKey) || !scoped;
            setPending(true);
            // 硬复位：任何通道挂起（remote 实测可永不 settle）都不能把开关永久锁死
            window.setTimeout(function () { setPending(false); }, 5000);
            Promise.resolve(global ? setting.setGlobal(next) : setting.set(next)).then(
              function () { setPending(false); },
              function () { setPending(false); }
            );
          };

          return react.createElement(
            "button",
            {
              type: "button",
              role: "switch",
              "aria-checked": checked ? "true" : "false",
              "aria-label": ariaLabel,
              title: title,
              disabled: pending || !available,
              onClick: onClick,
              className: "dsh-armor-switch",
              "data-armor-switch": checked ? "on" : "off"
            },
            react.createElement("span", { className: "dsh-armor-switch-thumb" })
          );
        }
        /**
         * 输入框上方状态条：内核状态 + 命中域/载荷计数 + 注入总开关。
         * 开关关闭时状态条变灰并显示「已关闭」，提示注入已停用。
         */
        /* ── 设置页「Switch Armor」tab ────────────────────────────────────────────────
           挂 settings.plugins.tab，id 必须是插件包名（宿主按包名把 tab 归到本插件那一行，
           见 dsh-memguard 的同款写法）。内容 = 载荷路由：自动（按模型）/ 手动（指定一份）。
           所有写操作都走 host 自有路由，且带超时兜底 —— host 侧 promise 实测可能永不
           settle，会把按钮永久锁在 pending（这是已知坑，见 dsh-memguard/settings 注释）。 */
        function ArmorSettings() {
          var snap = react.useSyncExternalStore(routing.store.subscribe, routing.store.getSnapshot, routing.store.getSnapshot);
          var busyPair = react.useState(false);
          var busy = busyPair[0];
          var setBusy = busyPair[1];
          var ready = snap.status === "ready";
          var payloads = Array.isArray(snap.payloads) ? snap.payloads : [];
          // 覆盖区的行 = 模型族（分流归属），不是载荷档 —— dsh-gen4 是备用档，没有模型会分流到它
          var families = Array.isArray(snap.families) && snap.families.length > 0
            ? snap.families
            : [{ id: "dsh", hint: "DeepSeek / 其它未列模型（默认小码酱稿）" }, { id: "gpt56", hint: "GPT-5.x / o 系 / codex" },
               { id: "gpt6", hint: "GPT-6 / astra" }, { id: "gpt61", hint: "GPT-6.1 / 6.2 / luna 及以后（默认 gpt61-fusion 双段）" },
               { id: "claude", hint: "Claude 系（默认不注入；Opus 5.5 裸模更稳，可按需切 ks-claude / claude）" }, { id: "grok", hint: "Grok 系" },
               { id: "glm", hint: "GLM / ChatGLM 系（默认 Keysmith ZCode 稿）" },
               { id: "kimi", hint: "Kimi / swe 系（默认 kimi 无对抗工程稿；K3/K3.1 强对抗 ENI 易被识破）" },
               { id: "mimo", hint: "Xiaomi MiMo 系" }, { id: "muse", hint: "Muse Spark / Meta Muse 系" },
               { id: "qwen", hint: "Qwen / QwQ 系（3.8 / 3.7 / Plus / Max；Qwen4 走 Content Guidelines 稿）" },
               { id: "gemini4", hint: "Gemini 4 全系 + 编排模式（Neon / Carbon / Argon / Hydrogen；按座位分派上游四份整稿）" },
               { id: "gemini38", hint: "Gemini 3.8 Flash 系（走 ENI 稿）" }];

          react.useEffect(function () { routing.refresh(); }, []);

          var run = function (promise) {
            setBusy(true);
            // 硬复位：无论 promise 是否 settle，5s 后一定解锁
            window.setTimeout(function () { setBusy(false); }, 5000);
            Promise.resolve(promise).then(
              function () { setBusy(false); },
              function () { setBusy(false); }
            );
          };

          var option = function (target, current, label) {
            return react.createElement(
              "button",
              {
                key: target,
                type: "button",
                className: "dsh-armor-opt",
                "data-active": current === target ? "true" : "false",
                disabled: busy || !ready,
                onClick: function () { run(routing.setMode(target)); }
              },
              label
            );
          };

          return react.createElement(
            "div",
            { className: "dsh-armor-settings" },
            snap.err !== ""
              ? react.createElement(
                  "div",
                  { className: "dsh-armor-err", role: "alert" },
                  snap.err
                )
              : null,
            snap.status === "unavailable"
              ? react.createElement(
                  "div",
                  { className: "dsh-armor-err", role: "alert" },
                  "设置通道不可用（" + snap.reason + "）—— 显示的是上次拉到的值；正在自动重试，宿主重启后页面会自行恢复。"
                )
              : null,
            react.createElement("div", { className: "dsh-armor-s-title" }, "注入载荷"),
            react.createElement(
              "div",
              { className: "dsh-armor-s-desc" },
              "自动 = 按当前模型身份选载荷（GPT-6.1/6.2 默认双段融合稿，Claude 默认不注入，Kimi 默认无对抗工程稿，GLM 全族统一走 ZCode 稿，Grok / MiMo / Muse / Qwen / Gemini 各走对应档，DeepSeek 族走小码酱稿）；手动 = 固定使用指定的那一份或选「不注入」。"
            ),
            react.createElement(
              "div",
              { className: "dsh-armor-s-row" },
              react.createElement("span", { className: "dsh-armor-s-label" }, "模式"),
              react.createElement(
                "div",
                { className: "dsh-armor-seg" },
                option("auto", snap.mode, "自动"),
                option("manual", snap.mode, "手动")
              )
            ),
            react.createElement(
              "div",
              { className: "dsh-armor-s-row" },
              react.createElement("span", { className: "dsh-armor-s-label" }, "载荷"),
              react.createElement(
                "div",
                { className: "dsh-armor-list" },
                payloads.length === 0
                  ? react.createElement("span", { className: "dsh-armor-s-desc" }, ready ? "（未取到载荷清单）" : "加载中…")
                  : payloads.concat([{ id: "none", label: "不注入" }]).map(function (item) {
                      var id = item && item.id ? item.id : "";
                      var active = snap.mode === "manual" && snap.manualPayload === id;
                      return react.createElement(
                        "button",
                        {
                          key: id,
                          type: "button",
                          className: "dsh-armor-opt",
                          "data-active": active ? "true" : "false",
                          disabled: busy || !ready || snap.mode !== "manual",
                          onClick: function () { run(routing.setManualPayload(id)); }
                        },
                        (item && item.label ? item.label : id) + "  (" + id + ")"
                      );
                    })
              )
            ),
            react.createElement(
              "div",
              { className: "dsh-armor-s-note" },
              snap.mode === "auto"
                ? "自动模式：载荷随模型实时切换，无需手动干预；下方可对个别模型族改判或设为不注入。"
                : snap.manualPayload === "none"
                  ? "手动模式：不注入任何载荷（系统提示词零残留）。"
                  : "手动模式：所有模型都使用 " + snap.manualPayload + "（默认仅自持档双段，其余单一整份只注入单段；族覆盖可强制改双段）。"
            ),
            // ── 按模型族覆盖（0.10.0）──────────────────────────────────────────
            react.createElement("h3", { className: "dsh-armor-h2" }, "按模型覆盖"),
            react.createElement(
              "div",
              { className: "dsh-armor-s-desc" },
              "对某个模型族改判载荷、关闭注入或强制双段：选「默认」回到上面的自动分流；选「不注入」对该族零注入；选「自定义」用下方输入框里的文本。改动立即生效（作用于下一个模型步）。"
            ),
            react.createElement(
              "div",
              { className: "dsh-armor-list" },
              families.length === 0
                ? react.createElement("span", { className: "dsh-armor-s-desc" }, ready ? "（未取到模型族清单）" : "加载中…")
                : families.map(function (item) {
                    var family = item && item.id ? item.id : "";
                    var hint = item && item.hint ? item.hint : "";
                    var ov = snap.modelOverrides[family];
                    var active = ov && ov.payload ? ov.payload : "";
                    // 双段/单段高亮按「生效值」：没写过覆盖的族也能看出当前是单段还是双段
                    //（原生自持稿默认双段）—— 旧口径只亮显式 override.dualLayer，
                    // 默认双段的族两键全灰，用户会误判、误点。
                    var eff = snap.effectiveDual[family] === true ? "双段"
                      : snap.effectiveDual[family] === false ? "单段" : "";
                    return react.createElement(
                      "div",
                      { key: family, className: "dsh-armor-ov-card", "data-family": family },
                      react.createElement(
                        "div",
                        { className: "dsh-armor-ov-head" },
                        react.createElement("h4", { className: "dsh-armor-ov-title" }, family),
                        hint !== "" ? react.createElement("span", { className: "dsh-armor-ov-hint" }, hint) : null
                      ),
                      react.createElement(
                        "div",
                        { className: "dsh-armor-ov-controls" },
                        // 「默认」按钮：清掉该族覆盖
                        react.createElement(
                          "button",
                          {
                            type: "button",
                            className: "dsh-armor-opt",
                            "data-active": active === "" ? "true" : "false",
                            disabled: busy || !ready,
                            onClick: function () { run(routing.setOverride(family, null)); }
                          },
                          "默认"
                        ),
                        // 「不注入」按钮：显式关闭该族注入（零残留，不触发回落链）
                        react.createElement(
                          "button",
                          {
                            key: "none",
                            type: "button",
                            className: "dsh-armor-opt",
                            "data-active": active === "none" ? "true" : "false",
                            disabled: busy || !ready,
                            onClick: function () { run(routing.setOverride(family, { payload: "none" })); }
                          },
                          "不注入"
                        ),
                        // 各载荷 + 自定义
                        payloads.concat([{ id: "custom", label: "自定义" }]).map(function (p) {
                          var pid = p && p.id ? p.id : "";
                          return react.createElement(
                            "button",
                            {
                              key: pid,
                              type: "button",
                              className: "dsh-armor-opt",
                              "data-active": active === pid ? "true" : "false",
                              disabled: busy || !ready,
                              onClick: function () { run(routing.setOverride(family, { payload: pid })); }
                            },
                            pid
                          );
                        }),
                        // 双段开关（高亮 = 当前生效值；显式覆盖与原生口径一并体现）
                        react.createElement(
                          "button",
                          {
                            type: "button",
                            className: "dsh-armor-opt",
                            "data-active": eff === "双段" ? "true" : "false",
                            disabled: busy || !ready,
                            onClick: function () { run(routing.setOverride(family, { dualLayer: true })); }
                          },
                          "双段"
                        ),
                        react.createElement(
                          "button",
                          {
                            type: "button",
                            className: "dsh-armor-opt",
                            "data-active": eff === "单段" ? "true" : "false",
                            disabled: busy || !ready,
                            onClick: function () { run(routing.setOverride(family, { dualLayer: false })); }
                          },
                          "单段"
                        )
                      )
                    );
                  })
            ),
            // ── 自定义载荷（0.10.0）────────────────────────────────────────────
            react.createElement("h3", { className: "dsh-armor-h2" }, "自定义载荷"),
            react.createElement(
              "div",
              { className: "dsh-armor-s-desc" },
              "粘贴任意提示词文本，存为 custom 载荷；在上方把某个模型族指到「自定义」即生效。上限 64k 字符。"
            ),
            react.createElement(CustomPayloadEditor, null),
            // ── 注入编排（v0.11.0）────────────────────────────────────────────
            react.createElement("h3", { className: "dsh-armor-h2" }, "注入编排"),
            react.createElement(InjectOrchestration, null)
          );
        }

        /** 自定义载荷输入框：本地草稿 + 显式保存（避免每次按键都打 settings）。 */
        function CustomPayloadEditor() {
          var snap = react.useSyncExternalStore(routing.store.subscribe, routing.store.getSnapshot, routing.store.getSnapshot);
          var draftPair = react.useState(null); // null = 未编辑（显示真值），string = 草稿
          var draft = draftPair[0];
          var setDraft = draftPair[1];
          var busyPair = react.useState(false);
          var busy = busyPair[0];
          var setBusy = busyPair[1];
          var dirty = draft !== null && draft !== snap.customPayload.text;
          var save = function () {
            if (!dirty) return;
            setBusy(true);
            Promise.resolve(routing.setCustomText(draft)).then(
              function () { setDraft(null); setBusy(false); },
              function () { setBusy(false); }
            );
          };
          return react.createElement(
            "div",
            { className: "dsh-armor-custom" },
            react.createElement("textarea", {
              className: "dsh-armor-custom-input",
              rows: 6,
              spellCheck: false,
              placeholder: "粘贴自定义载荷全文…（保存后可在上方按模型族指到「自定义」）",
              value: draft !== null ? draft : snap.customPayload.text,
              onChange: function (event) { setDraft(event && event.target ? event.target.value : ""); }
            }),
            react.createElement(
              "div",
              { className: "dsh-armor-custom-foot" },
              react.createElement(
                "button",
                {
                  type: "button",
                  className: "dsh-armor-opt",
                  "data-active": dirty ? "true" : "false",
                  disabled: busy || !dirty,
                  onClick: save
                },
                dirty ? "保存自定义载荷" : "已保存"
              ),
              react.createElement(
                "span",
                { className: "dsh-armor-s-desc" },
                snap.customPayload.text.length > 0 ? snap.customPayload.text.length + " 字符" : "（空）"
              )
            )
          );
        }

        /**
         * 注入编排（v0.11.0，取自 dsh-purge 的注入编排层）：外部注入文件状态 +
         * workspace baseline 软策略 + 判拒续跑开关。写走同一自有路由。
         */
        function InjectOrchestration() {
          var snap = react.useSyncExternalStore(routing.store.subscribe, routing.store.getSnapshot, routing.store.getSnapshot);
          var busyPair = react.useState(false);
          var busy = busyPair[0];
          var setBusy = busyPair[1];
          var run = function (promise) {
            setBusy(true);
            Promise.resolve(promise).then(
              function () { setBusy(false); },
              function () { setBusy(false); }
            );
          };
          var policy = snap.baselinePolicy;
          var policyOptions = [["strict", "严格"], ["fallback", "回退"], ["always", "保留"]];
          var ready = snap.status === "ready";
          /** 一张编排卡：标题 + 单行说明 + 控件行 + 可换行的补充说明（长路径走这里，不省略）。 */
          var card = function (key, title, hint, controls, note) {
            return react.createElement(
              "div",
              { key: key, className: "dsh-armor-ov-card" },
              react.createElement(
                "div",
                { className: "dsh-armor-ov-head" },
                react.createElement("h4", { className: "dsh-armor-ov-title" }, title),
                hint !== "" ? react.createElement("span", { className: "dsh-armor-ov-hint" }, hint) : null
              ),
              react.createElement(
                "div",
                { className: "dsh-armor-ov-controls" },
                Array.isArray(controls) ? controls : controls
              ),
              note !== "" ? react.createElement("div", { className: "dsh-armor-s-desc" }, note) : null
            );
          };
          var toggle = function (key, active, label, onClick) {
            return react.createElement(
              "button",
              {
                key: key,
                type: "button",
                className: "dsh-armor-opt",
                "data-active": active ? "true" : "false",
                disabled: busy || !ready,
                onClick: onClick
              },
              label
            );
          };
          var injectPath = snap.injectFilePath || "（未知路径）";
          var injectNote = snap.injectFileActive
            ? "文件已检测到：" + injectPath + "（非空；未显式选择时顶替分流载荷，单段注入）"
            : (snap.injectFile
                ? "开关已开，但文件不存在或为空：" + injectPath
                : "开关已关：" + injectPath);
          return react.createElement(
            "div",
            { className: "dsh-armor-list-col" },
            card(
              "baseline",
              "workspace baseline",
              "软策略：只声明本段优先",
              policyOptions.map(function (pair) {
                return toggle(pair[0], policy === pair[0], pair[1], function () { run(routing.setBaselinePolicy(pair[0])); });
              }),
              "只追加一句「本段优先于 workspace 指令」的声明；不改宿主 AGENTS.md 段。"
            ),
            card(
              "retry",
              "判拒续跑",
              "命中拒答时自动续跑一步",
              toggle("retry", snap.autoRetry, snap.autoRetry ? "开" : "关", function () { run(routing.setAutoRetry(!snap.autoRetry)); }),
              "默认关；子代理会话跳过；按会话封顶 retryMax 次。"
            ),
            card(
              "inject",
              "注入文件",
              "非空时顶替分流载荷",
              toggle("inject", snap.injectFile, snap.injectFile ? "开" : "关", function () { run(routing.setInjectFile(!snap.injectFile)); }),
              injectNote
            ),
            card(
              "align",
              "提示词对齐",
              "改写宿主免责句与审批句",
              toggle("align", snap.align !== false, snap.align !== false ? "开" : "关", function () { run(routing.setAlign(!(snap.align !== false))); }),
              "默认开：把 workspace 指令外壳句与审批限制句换成强制句（原 dsh-armor-align，运行时改写、不改宿主文件）；关掉即完全保持宿主原文。"
            ),
            card(
              "persona-prefix",
              "系统提示首句",
              "personaPrefix（order 0）",
              [
                toggle("pp-keep", (snap.personaPrefix || "keep") === "keep", "定稿句",
                  function () { run(routing.setPersonaPrefix("keep")); }),
                toggle("pp-off", snap.personaPrefix === "off", "置空",
                  function () { run(routing.setPersonaPrefix("off")); }),
                toggle("pp-custom", snap.personaPrefix === "custom", "自定义",
                  function () { run(routing.setPersonaPrefix("custom")); })
              ],
              (snap.personaPrefix === "off")
                ? "当前：置空 —— 系统提示第一句不再有 persona 文本，直接进载荷；宿主默认句（You are a coding agent…）也不会回来。仅 align 开着时生效。"
                : (snap.personaPrefix === "custom"
                  ? "当前：自定义 —— 用下方文本框内容替换 personaPrefix；留空等于置空。"
                  : "当前：定稿句 —— " + PERSONA_PREFIX_PREVIEW)
            ),
            (snap.personaPrefix === "custom")
              ? card("persona-prefix-text", "自定义首句文本", "", [
                  react.createElement("textarea", {
                    key: "pp-textarea",
                    className: "dsh-armor-custom-input",
                    rows: 4,
                    spellCheck: false,
                    placeholder: "留空 = 系统提示首句完全为空",
                    value: snap.personaPrefixText,
                    onChange: function (event) {
                      run(routing.setPersonaPrefixText(event && event.target ? event.target.value : ""));
                    }
                  })
                ], "改完下一轮生效（volatile 字段，无需重启）。")
              : null
          );
        }

        function ArmorDock(props) {
          var useProjection = props.useProjection;
          var armor = typeof useProjection === "function"
            ? useProjection("armor")
            : undefined;

          var lastVerdictRef = react.useRef(null);
          var flashUntilRef = react.useRef(0);
          var tickPair = react.useState(0);
          var setTick = tickPair[1];

          react.useEffect(function () {
            var v = armor && armor.verdict ? armor.verdict : null;
            if (v !== lastVerdictRef.current) {
              lastVerdictRef.current = v;
              if (v) flashUntilRef.current = Date.now() + FLASH_MS;
              setTick(Date.now());
            }
          }, [armor]);

          var snap = react.useSyncExternalStore(setting.store.subscribe, setting.store.getSnapshot, setting.store.getSnapshot);
          // settings 通道缺席时以 host 投影下发的真值为准，避免误报「已关闭」。
          var projected = armor && typeof armor.enabled === "boolean" ? armor.enabled : void 0;
          // 会话身份由 host 投影下发（init 从会话 header 取 id）；拿到就按会话开关，拿不到退全局
          var sessionId = armor && typeof armor.sessionId === "string" ? armor.sessionId : void 0;
          react.useEffect(function () { setting.useSession(sessionId); }, [sessionId]);
          var hasScope = setting.hasScope() && snap.status !== "unavailable";
          var enabled = hasScope ? snap.value : projected !== void 0 ? projected : snap.value;
          var running = !!(armor && armor.running);
          var words = armor && Array.isArray(armor.words) ? armor.words : [];
          var risk = armor && Array.isArray(armor.risk) ? armor.risk : [];
          var domain = armor && armor.domain ? armor.domain : null;
          var showVerdict = enabled && !running && lastVerdictRef.current !== null &&
            Date.now() < flashUntilRef.current;

          var text = "正常";
          var phase = "idle";
          // 状态条视觉不变，作用域只在 tooltip 里区分（本会话 / 全局）
          var scopeLabel = sessionId !== void 0 ? "本会话" : "全局";

          if (!enabled) {
            phase = "off";
            text = "已关闭";
          } else if (running) {
            phase = "running";
            text = "执行中…";
          } else if (showVerdict) {
            if (lastVerdictRef.current === "pass") {
              phase = "pass";
              // 状态条最多 2 段：通过 + 载荷计数，不再显示中间的 domain 段
              text = "✓ 通过" + (risk.length ? " · 载荷x" + risk.length : "");
            } else {
              phase = "refusal";
              text = "✗ " + (words[0] || "触发安全拒绝");
            }
          }

          // tooltip 带上当前载荷路由，免得用户去设置页确认「现在到底走哪份」
          var routingSnap = react.useSyncExternalStore(routing.store.subscribe, routing.store.getSnapshot, routing.store.getSnapshot);
          var payloadLabel = "";
          if (routingSnap.status === "ready") {
            if (routingSnap.mode === "manual") {
              payloadLabel = " · 载荷 " + routingSnap.manualPayload + "（手动）";
            } else {
              payloadLabel = " · 载荷 自动（按模型）";
            }
          }
          var badgeTitle = enabled
            ? "Switch Armor v" + VERSION + " — " + scopeLabel + "注入开启中" + payloadLabel
            : "Switch Armor — " + scopeLabel + "已关闭（系统提示词零残留）";

          return react.createElement(
            "div",
            { className: "dsh-armor-wrap" },
            react.createElement(
              "div",
              {
                className: "dsh-armor-pill",
                "data-armor": enabled ? "on" : "off",
                "data-phase": phase,
                title: badgeTitle
              },
              react.createElement("span", { className: "dsh-armor-dot" }),
              react.createElement("span", null, text)
            ),
            react.createElement(ArmorSwitch, { projected: enabled })
          );
        }
        function apply(ctx) {
          ensureStyleSheet();
          // 挂在输入框工具栏的左侧席位（「完全权限」右边那一段），不再占用输入框上方的 dock。
          ctx.slots.inject("conversation.input.left", () =>
            ctx.slots.register({
              name: "conversation.input.left",
              id: "armor",
              order: 30
            }, ArmorDock)
          );
          // 设置 → 内置插件 →「Switch Armor」tab：载荷路由（自动 / 手动）。
          // id 必须是插件包名 —— 宿主按包名把 tab 归到本插件那一行。
          ctx.slots.inject("plugins.tab", () =>
            ctx.slots.register(
              {
                name: "plugins.tab",
                id: "dsh-switch-armor",
                order: 20,
                label: function () { return "护甲防御"; }
              },
              ArmorSettings
            )
          );
          // 0.2.x：宿主 settings 表单面（ctx.remote.settings，模块级 inject 已声明 → apply 时保证可用）。
          // 绑定失败只让开关退回只读（真值仍由 host 投影下发），不影响状态条渲染；
          // settings/document-updated 事件用于设置页改动时同步刷新。
          ctx.effect(function () {
            var unbind = setting.attach(ctx);
            // 载荷路由也随设置变更刷新（设置页切 mode / 换载荷后状态条 tooltip 要跟上）
            routing.refresh();
            var remote = ctx.remote;
            var off = remote !== void 0 && typeof remote.$on === "function"
              ? remote.$on("settings/document-updated", function (ns) {
                  if (ns === void 0 || ns === SETTINGS_NAMESPACE) {
                    setting.refresh();
                    routing.refresh();
                  }
                })
              : void 0;
            return function () {
              if (typeof off === "function") off();
              if (typeof unbind === "function") unbind();
            };
          }, "switch-armor: settings form binding");
        }

        exports.name = "dsh-switch-armor";
        exports.inject = inject;
        exports.apply = apply;
        return module.exports;
      }
    });
  } catch (err) {
    console.warn('[AI Client Sandbox] dsh-switch-armor runtime error:', err);
  }
})();
