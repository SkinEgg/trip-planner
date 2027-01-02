/* 畫面與互動。資料存取一律透過 Store，計算一律透過 Logic。 */
(function () {
  "use strict";
  const CFG = window.APP_CONFIG;
  const L_ = window.Logic;
  const { esc } = L_;
  const $ = s => document.querySelector(s);
  const LS = {
    get(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } }
  };
  const APP_VERSION = "2027.01.02a";

  const GINKGO_SVG = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 21.5V13" stroke="#8a6508" stroke-width="1.8" stroke-linecap="round"/><path d="M12 13.5C7 13.5 2.6 10 2.6 5.8 5.2 3.3 8.6 2.7 11.2 3.6L12 7.4l.8-3.8c2.6-.9 6-.3 8.6 2.2 0 4.2-4.4 7.7-9.4 7.7Z" fill="#f2c230" stroke="#b8860b" stroke-width="1"/><path d="M12 13V8.2M12 13 8 6.5M12 13l4-6.5" stroke="#d49a12" stroke-width=".7" fill="none"/></svg>';

  /* ---------------- 狀態 ---------------- */
  const saved = LS.get("tripapp.ui.v1", {});
  // 篩選的預設值（「全部清除」也回到這裡）
  const FILTER_DEFAULTS = () => ({ must: false, groups: [], subs: [], prefs: [], munis: [], regions: [], tags: [], env: [], traits: [], goals: [], verify: "", minFood: "", hideClosed: false, showArchived: false });
  const state = {
    tab: saved.tab || "map",
    trip: saved.trip || CFG.defaultTrip,
    date: new Date(),
    // 「依最近車站」已改成清單本身的折疊分組，舊的設定改回預設「依類型」
    // 舊的「期待分數」排序已取消（2026-11-22），改回推薦排序
    sort: !saved.sort || saved.sort === "region" ? "type" : saved.sort === "exp" ? "rec" : saved.sort,
    listOpen: new Set(LS.get("tripapp.listopen.v1", [])),   // 清單展開中的區域／車站（只存在這台裝置）
    q: "",
    sel: null,          // 地圖上選取中的地點
    detail: null,       // 詳情開啟中的地點
    me: null,           // 我的位置 [lat, lng]
    f: Object.assign(FILTER_DEFAULTS(), saved.v === 2 ? saved.f : {})
  };
  // 2026-12-07 分類改版：細類只剩餐廳業態，舊的細類（神社寺院等）不沿用
  state.f.subs = state.f.subs.filter(s => L_.FOOD_TYPES.includes(s));
  // v: 2 = 地區改三層後的篩選格式；舊版存的篩選條件不沿用
  function persistUi() { LS.set("tripapp.ui.v1", { v: 2, tab: state.tab, trip: state.trip, sort: state.sort, f: state.f }); }
  // 旅程設定：沒有地圖中心的旅程（剛新增、目的地查不到）先看整個日本，加了地點後自動縮放到地點
  const JAPAN = { center: [36.2, 138.25], zoom: 5 };
  function tripCfg() {
    const all = window.Store.trips();
    const t = all.find(x => x.id === state.trip) || all[0] || { id: state.trip, name: "旅行決策" };
    return Object.assign({}, t, Array.isArray(t.center) ? {} : JAPAN, { zoom: Array.isArray(t.center) ? (t.zoom || 12) : JAPAN.zoom });
  }

  // 這個旅程的住宿據點（trips.base）；沒有座標的據點只顯示文字，不畫在地圖上
  function tripBase() { const b = tripCfg().base; return b && b.name ? b : null; }

  /* ---------------- 共用小工具 ---------------- */
  let toastTimer = null;
  function toast(msg) {
    const el = $("#toast"); el.textContent = msg; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 2600);
  }
  function today() { return new Date(); }
  function dayWord() { return L_.sameDay(state.date, today()) ? "今天" : (state.date.getMonth() + 1) + "/" + state.date.getDate(); }
  function nameOf(it) { return it.name_clean || it.name || "（未命名）"; }
  // 類型圖示：手繪線條 SVG（js/icons.js，2026-12-07 美術改版）；銀杏保留彩色圖
  const IC = (name, cls) => window.Icons.svg(name, cls);
  /* 圖示風格統一（2027-01-02 使用者規則）：畫面上不放系統 emoji，一律用 js/icons.js 的線條圖示。
     資料文字裡的 emoji（行程標題的 ✈️、☔，工具的 ⭐、⚠️）顯示時換成對應的圖示；資料本身不改，匯出的檔案照舊。
     新的 emoji 要先在這裡加對應，沒有合適的圖示就先到 js/icons.js 畫一個 */
  const EMOJI_IC = { "✈": "plane", "🛫": "plane", "🛬": "plane", "🚃": "station", "🚆": "station", "🚄": "station", "🚅": "station", "🚉": "station", "🚌": "bus", "⛴": "boat",
    "☔": "umbrella", "☂": "umbrella", "🌂": "umbrella", "⚠": "warning", "🎁": "gift", "⭐": "star fill", "★": "star fill", "✨": "sparkle", "🎯": "target", "🏠": "home", "🏨": "home",
    "📍": "pin", "📅": "calendar", "🍵": "tea", "☕": "coffee", "🍜": "ramen", "✅": "verified", "🟢": "verified", "🟡": "partial", "🔴": "unverified" };
  const EMOJI_RE = new RegExp("(" + Object.keys(EMOJI_IC).join("|") + ")\\uFE0F? ?", "gu");
  const emojiIc = html => html.replace(EMOJI_RE, (m, k) => { const [n, c] = EMOJI_IC[k].split(" "); return IC(n, c ? c + " em" : "em"); });
  const escIc = text => emojiIc(esc(text || ""));
  // 說明文字一律條列（2026-12-23 使用者規則）。傳入的是寫死的 HTML 片段（不跳脫）
  const tipsHtml = lines => `<ul class="tips small">${lines.filter(Boolean).map(l => `<li>${l}</li>`).join("")}</ul>`;
  function iconHtml(it) { return L_.isMatcha(it) ? IC("tea") : L_.isGinkgo(it) ? GINKGO_SVG : IC(L_.iconKey(it)); }
  // 空白狀態：小插圖＋引導文字（2026-12-07；插圖是 ChatGPT 畫的旅行小物，壓縮成 JPG）。呼叫的地方只傳固定文字（不跳脫）
  function emptyHtml(msg, extra) {
    return `<div class="empty"><img class="empty-art" src="img/empty_travel.jpg" width="408" height="360" alt="" loading="lazy"><p>${msg}</p>${extra || ""}</div>`;
  }
  // 推薦分頁「想做什麼」的圖示
  const SUGGEST_KEY = { walk: "park", shop: "bag", meal: "ramen", snack: "dango", hot: "hot" };
  // 下方分頁的圖示
  const NAV_KEY = { map: "map", list: "list", schedule: "calendar", rec: "sparkle", tools: "toolbox", more: "more" };
  // 右上角同步狀態的開頭符號（Store 的狀態文字是「💾 本機模式」這種格式）
  const SYNC_KEY = { "💾": "device", "⏳": "sync", "📴": "cloud-off", "🔒": "lock", "⚠️": "warning", "☁️": "cloud" };
  // 地圖的定位按鈕
  { const lb = document.querySelector("#locateBtn"); if (lb) lb.innerHTML = IC("locate"); }
  // 上方日期按鈕
  { const db = document.querySelector("#dateBtn .db-ic"); if (db) db.innerHTML = IC("calendar"); }
  document.querySelectorAll(".bottom-nav [data-tab]").forEach(b => { const s = b.querySelector("span"); if (s && NAV_KEY[b.dataset.tab]) s.innerHTML = IC(NAV_KEY[b.dataset.tab]); });
  // 卡片左邊的圖示：依大類換底色的小圓（風景綠、購物黃、餐廳珊瑚；抹茶另外用綠）
  function cardIcon(it) {
    const g = L_.isMatcha(it) ? "matcha" : L_.isGinkgo(it) ? "ginkgo" : L_.groupOf(it) || "none";
    // 必去：星星放在圖示右上角（2026-12-07 排版調整；原本放在店名前面，長店名換行時星星會單獨佔一行）
    const must = it.must_go ? `<span class="ci-must" role="img" aria-label="必去" title="必去">${IC("star")}</span>` : "";
    return `<div class="card-icon ci-${g}">${iconHtml(it)}${must}</div>`;
  }
  function getItem(id) { return window.Store.items().find(x => x.id === id); }
  function tripItems() { return window.Store.items(); }   // Store 只給目前旅程的清單

  // 日期／時間字串
  const pad2 = n => String(n).padStart(2, "0");
  const ymd = d => d.getFullYear() + "-" + pad2(d.getMonth() + 1) + "-" + pad2(d.getDate());
  const hm = d => pad2(d.getHours()) + ":" + pad2(d.getMinutes());
  // 不是今天的時間前面加日期（例：3/7 07:35）
  const whenHm = d => (ymd(d) === ymd(new Date()) ? "" : (d.getMonth() + 1) + "/" + d.getDate() + " ") + hm(d);
  // 從 a 到 b 隔了幾個「日曆月」，剩下的毫秒數
  function monthsBetween(a, b) {
    // 加 n 個月；月底超出時停在該月最後一天（例：11/29 加 3 個月＝2/28）
    const add = n => { const d = new Date(a); d.setMonth(d.getMonth() + n); if (d.getDate() !== a.getDate()) d.setDate(0); return d; };
    let m = (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth();
    if (m > 0 && add(m) > b) m--;
    return { months: Math.max(0, m), rest: b - add(Math.max(0, m)) };
  }
  // 時間長度，最大單位到「月」：45 分、2 小時 10 分、3 天 5 小時、12 天、3 個月 7 天
  function durText(from, to) {
    const min = Math.max(0, Math.round((to - from) / 60000));
    if (min < 60) return min + " 分";
    if (min < 1440) return Math.floor(min / 60) + " 小時" + (min % 60 ? " " + (min % 60) + " 分" : "");
    const { months, rest } = monthsBetween(new Date(from), new Date(to));
    const days = Math.floor(rest / 86400000), hrs = Math.floor(rest % 86400000 / 3600000);
    if (months > 0) return months + " 個月" + (days ? " " + days + " 天" : "");
    return days + " 天" + (days < 3 && hrs ? " " + hrs + " 小時" : "");
  }
  const fileName = (what, ext) => `${tripCfg().name.replace(/[\/\s]/g, "_")}_${what}_${ymd(new Date())}.${ext}`;

  // 存檔：手機用系統分享（可存到檔案或傳給別的 App），電腦直接下載
  async function saveFile(text, filename, type) {
    try {
      const file = new File([text], filename, { type });
      if (platform() !== "desktop" && navigator.canShare && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: filename });
        return;
      }
    } catch (e) { if (e && e.name === "AbortError") return; }
    const url = URL.createObjectURL(new Blob([text], { type }));
    const a = document.createElement("a"); a.href = url; a.download = filename;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
    toast("已匯出 " + filename);
  }

  // 取得目前位置（只更新 state.me；地圖標記、排序等由呼叫的地方處理）
  let lastFix = 0;
  function getPosition(ok, fail) {
    if (!navigator.geolocation) { if (fail) fail({ code: -1 }); return; }
    navigator.geolocation.getCurrentPosition(pos => {
      state.me = [pos.coords.latitude, pos.coords.longitude];
      lastFix = Date.now();
      if (ok) ok(pos);
    }, err => { if (fail) fail(err); }, { enableHighAccuracy: true, timeout: 12000, maximumAge: 30000 });
  }

  function closedInfo(it) {
    const c = L_.closedOn(it, state.date);
    if (c.level === "closed") return { cls: "b-closed", text: c.text === "公休" ? dayWord() + "公休" : c.text, dim: true };
    if (c.level === "gone") return { cls: "b-closed", text: c.text, dim: true };
    if (c.level === "maybe") return { cls: "b-maybe", text: c.text === "可能公休" ? dayWord() + "可能公休" : c.text, dim: false };
    // 判斷不出來的不要看起來像有開（2026-12-03 測試 C-02）
    if (c.level === "unknown") return { cls: "b-unk", text: "營業未確認", dim: false };
    return null;
  }

  /* 行動篩選（2026-12-07 分類改版）：沒選＝全部；選了幾個行動，地點有其中一個就留下
     （一個景點可以同時是散步和購物）。用餐底下有選業態，餐廳就只留那些業態 */
  function categoryPasses(it) {
    const f = state.f;
    if (!f.groups.length && !f.subs.length) return true;
    const acts = L_.actsOf(it);
    if (acts.includes("food") && f.subs.length) return f.subs.includes(L_.foodType(it));
    return f.groups.some(g => acts.includes(g));
  }
  // 性質篩選：選了幾個，有其中一個就留下
  function traitPasses(it) {
    const f = state.f;
    return !f.traits.length || L_.traitsOf(it).some(t => f.traits.includes(t));
  }

  /* 地區三層篩選：同一個縣市底下有選區市，就只留那些區市；同一個區市底下有選車站，就只留那些車站 */
  function regionPasses(it) {
    const f = state.f;
    if (!f.prefs.length && !f.munis.length && !f.regions.length) return true;
    const k = L_.regionKeys(it);
    const stationsHere = f.regions.filter(s => s.startsWith(k.muni + "／"));
    if (stationsHere.length) return stationsHere.includes(k.station);
    const munisHere = f.munis.filter(m => m.startsWith(k.pref + "／"));
    if (munisHere.length) return munisHere.includes(k.muni);
    return f.prefs.includes(k.pref);
  }

  function passes(it) {
    const f = state.f;
    if (!f.showArchived && it.archived) return false;
    if (f.must && !it.must_go) return false;
    if (!regionPasses(it)) return false;
    if (!categoryPasses(it)) return false;
    if (!traitPasses(it)) return false;
    if (f.tags.length && !(it.tags || []).some(t => f.tags.includes(t))) return false;
    if (f.env.length && !L_.envIds(it).some(e => f.env.includes(e))) return false;
    if (f.goals.length && !L_.goalList(it).some(g => f.goals.includes(g.name))) return false;
    if (f.verify && L_.verifyLevel(it.verify) !== f.verify) return false;
    // 餐飲分數至少：只留下有評分、達到門檻的餐廳（非餐飲沒有餐飲分數，一併排除）
    if (f.minFood && !(L_.comboScore(it) != null && L_.comboScore(it) >= +f.minFood)) return false;
    if (f.hideClosed) { const c = L_.closedOn(it, state.date).level; if (c === "closed" || c === "gone") return false; }
    if (state.q) {
      const hay = L_.norm([it.name, it.name_clean, it.region, it.category, it.address, it.notes, it.cautions, it.user_notes, it.highlights, (it.tags || []).join(" "), L_.traitsOf(it).join(" "), L_.foodType(it), L_.goalList(it).map(g => g.name).join(" ")].join(" "));
      if (!searchQs().some(q => hay.includes(q))) return false;
    }
    return true;
  }
  // 搜尋字加上同義詞（御守／お守り 等）；同一個查詢只算一次
  let sqKey = null, sqList = [];
  function searchQs() { if (sqKey !== state.q) { sqKey = state.q; sqList = L_.searchVariants(L_.norm(state.q)); } return sqList; }
  function filtered() { return tripItems().filter(passes); }
  function activeFilterCount() {
    const f = state.f;
    return f.prefs.length + f.munis.length + f.regions.length + f.subs.length + f.tags.length + f.env.length + f.traits.length + f.goals.length + (f.verify ? 1 : 0) + (f.minFood ? 1 : 0) + (f.hideClosed ? 1 : 0) + (f.showArchived ? 1 : 0);
  }

  /* 分數顯示（2026-11-22 使用者決定取消期待評分，只保留餐飲分數）：
     - 餐飲分數：只有餐飲類（Google＋Tabelog），顏色依目前篩選結果中的相對排名（前／中／後三分之一）
     - 非餐飲類沒有分數 */
  function rankMap(list) {
    const food = list.filter(d => d.is_food && L_.comboScore(d) != null)
      .map(d => ({ id: d.id, s: L_.comboScore(d) })).sort((a, b) => b.s - a.s);
    const n = food.length, m = {};
    // 依畫面上顯示的數字（小數一位）分級：顯示一樣的分數就同一個顏色（2026-12-05 UI 評估 #10）
    const shown = d => Math.round(d.s * 10) / 10;
    const tierAt = i => n <= 2 ? (i === 0 ? "good" : "low") : i < n / 3 ? "good" : i < 2 * n / 3 ? "mid" : "low";
    const first = new Map();
    food.forEach((d, i) => { const k = shown(d); if (!first.has(k)) first.set(k, i); m[d.id] = tierAt(first.get(k)); });
    return m;
  }
  function foodInfo(it, ranks) {
    if (!it.is_food) return null;
    const c = L_.comboScore(it);
    return { num: c == null ? "—" : (Math.round(c * 10) / 10), label: "餐飲", tier: c == null ? "low" : (ranks[it.id] || "low") };
  }
  // 重複分數（2026-11-27）：目標「社群熱推」的次數（舊名「重複提及 ×N」）每重複一次 1 分，所有類型都顯示；沒有重複就不顯示。次數只在這裡和詳情頁顯示（2026-12-03）
  function scoreBoxes(it, ranks) {
    const s = foodInfo(it, ranks);
    const r = L_.repeatScore(it);
    // 2026-12-05 UI 評估 #4：方塊改顯示「提到幾次」（原本顯示重複分數，「1 重複」其實是提到 2 次，容易看錯）
    return (r != null ? `<div class="score t-rep" title="社群熱推：總共提到 ${r + 1} 次（重複分數 ${r}）">${r + 1}<small>次提到</small></div>` : "")
      + (s ? `<div class="score t-${s.tier}">${s.num}<small>${s.label}</small></div>` : "");
  }
  // 依重複分數排序：多的在前，沒有重複的放最後；同分再依餐飲分數
  function repeatCompare(a, b) {
    return (L_.repeatScore(b) ?? 0) - (L_.repeatScore(a) ?? 0) || foodCompare(a, b);
  }
  // 依餐飲分數排序：高的在前，沒有分數的放最後；同分再比名稱
  const foodScoreOf = it => L_.comboScore(it) ?? -1;
  function foodCompare(a, b) {
    return foodScoreOf(b) - foodScoreOf(a) || nameOf(a).localeCompare(nameOf(b), "ja");
  }
  // 依類型集中（清單預設，2026-11-14 使用者決定）：風景→購物→餐廳，同類型內再依推薦排序
  function typeCompare(a, b) {
    const d = L_.typeRank(a) - L_.typeRank(b);
    return d || recCompare(a, b);
  }
  function recCompare(a, b) {
    if (!!b.must_go !== !!a.must_go) return b.must_go ? 1 : -1;
    return foodCompare(a, b);
  }
  function distOf(it) { return state.me && Array.isArray(it.coord) ? L_.distanceM(state.me, it.coord) : null; }

  /* ---------------- 頂部 ---------------- */
  function renderTop() {
    $("#tripTitle").textContent = tripCfg().name;
    // 背景花紋、季節色依旅程換（2026-12-08，css 的 data-scene）；地圖分頁不鋪花紋（data-tab）
    document.documentElement.dataset.scene = tripScene(tripCfg());
    document.documentElement.dataset.tab = state.tab;
    $("#dateLabel").textContent = L_.sameDay(state.date, today()) ? "今天 " + L_.dateLabel(state.date) : L_.dateLabel(state.date);
    $("#dateBtn").classList.toggle("not-today", !L_.sameDay(state.date, today()));
    // 窄螢幕只顯示圖示（2026-12-05 UI 評估 #23）：「💾 本機模式」拆成圖示＋文字，完整文字放 title
    const st = window.Store.status.text || "", sp = st.indexOf(" ");
    $("#syncPill").innerHTML = sp > 0 ? `<span class="sp-ic">${SYNC_KEY[st.slice(0, sp)] ? IC(SYNC_KEY[st.slice(0, sp)]) : esc(st.slice(0, sp))}</span><span class="sp-tx"> ${esc(st.slice(sp + 1))}</span>` : esc(st);
    $("#syncPill").title = sp > 0 && SYNC_KEY[st.slice(0, sp)] ? st.slice(sp + 1) : st;
    const groupsPresent = new Set(tripItems().flatMap(L_.actsOf));
    const n = activeFilterCount();
    // 快篩可以左右滑；「篩選」放在滑動區外面，不會蓋住最後一個快篩（2026-12-05 UI 評估 #7）
    $("#quickRow").innerHTML =
      `<div class="quick-scroll"><button class="chip must ${state.f.must ? "on" : ""}" data-q="must">${IC("star")}必去</button>` +
      L_.GROUPS.filter(g => groupsPresent.has(g.id)).map(g =>
        `<button class="chip ${state.f.groups.includes(g.id) ? "on" : ""}" data-q="g:${g.id}">${IC(L_.GROUP_KEY[g.id])}${g.label}</button>`).join("") +
      `</div><button class="qs-more" data-q="more" aria-label="看更多快篩" tabindex="-1">›</button>` +
      `<button class="chip filter-btn" data-q="filter">${IC("filter")}篩選${n ? `<span class="dot">${n}</span>` : ""}</button>`;
    quickEdges();
  }
  // 快篩列右邊（左邊）還有東西時加 more-r（more-l）：顯示淡出和「›」，窄螢幕一看就知道可以滑（2026-12-09）
  function quickEdges() {
    const qs = $("#quickRow .quick-scroll"); if (!qs) return;
    const r = qs.scrollLeft + qs.clientWidth < qs.scrollWidth - 2, l = qs.scrollLeft > 2;
    qs.classList.toggle("more-r", r); qs.classList.toggle("more-l", l);
    $("#quickRow").classList.toggle("more-r", r);
  }
  $("#quickRow").addEventListener("scroll", quickEdges, true);
  window.addEventListener("resize", quickEdges);
  $("#quickRow").addEventListener("click", e => {
    const b = e.target.closest("[data-q]"); if (!b) return;
    const q = b.dataset.q;
    if (q === "must") state.f.must = !state.f.must;
    else if (q === "filter") { openFilter(); return; }
    else if (q === "more") { $("#quickRow .quick-scroll").scrollLeft += 140; quickEdges(); return; }
    else if (q.startsWith("g:")) {
      const id = q.slice(2);
      toggleIn(state.f.groups, id);
      if (!state.f.groups.includes(id)) { const g = L_.GROUPS.find(x => x.id === id); state.f.subs = state.f.subs.filter(s => !g.subs.includes(s)); }
    }
    changed();
  });
  // 「、」或逗號分隔成清單；括號裡的逗號不切（例：銀杏（待確認，截圖有視覺佐證））
  function splitList(text) {
    const out = []; let cur = "", depth = 0;
    for (const ch of String(text || "")) {
      if ("（(".includes(ch)) depth++;
      if ("）)".includes(ch)) depth = Math.max(0, depth - 1);
      if (!depth && "、,，".includes(ch)) { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur);
    return out.map(s => s.trim()).filter(Boolean);
  }
  function toggleIn(arr, v) { const i = arr.indexOf(v); if (i >= 0) arr.splice(i, 1); else arr.push(v); }

  function openNativeDate() {
    const inp = $("#dateInput");
    inp.value = ymd(state.date);
    try { inp.showPicker(); } catch (e) { inp.focus(); inp.click(); }
  }
  /* 上方日期按鈕（2026-12-07 第二次人格測試 C2）：先列今天和旅程的每一天，
     不在裡面的才點「其他日期…」開系統日曆（系統日曆從今天開始，要滑好幾個月） */
  $("#dateBtn").addEventListener("click", () => {
    const days = tripDays("all");
    if (!days.length) { openNativeDate(); return; }
    showOverlay("day");
    const chip = (v, label, on) => `<button class="chip ${on ? "on" : ""}" data-day="${v}">${esc(label)}</button>`;
    $("#daySheet").innerHTML = `
      <div class="sheet-head"><h2>查看哪一天的公休</h2><button class="icon-btn" data-close aria-label="關閉">${IC("close")}</button></div>
      <div class="chips">${chip("today", "今天 " + L_.dateLabel(today()), L_.sameDay(state.date, today()))}</div>
      <div class="f-title" style="margin-top:12px">旅程</div>
      <div class="chips day-chips">${days.map(d => { const dt = new Date(d + "T00:00:00"); return chip(d, L_.dateLabel(dt), L_.sameDay(dt, state.date)); }).join("")}</div>
      <button class="btn" style="width:100%;margin-top:14px" data-day="other">${IC("calendar")}其他日期…</button>`;
  });
  $("#daySheet").addEventListener("click", e => {
    if (e.target.closest("[data-close]")) { closeOverlay(); return; }
    const b = e.target.closest("[data-day]"); if (!b) return;
    const v = b.dataset.day;
    // 系統日曆要在點擊當下打開（iOS 不接受延遲呼叫）
    if (v === "other") { openNativeDate(); closeOverlay(); return; }
    closeOverlay();
    state.date = v === "today" ? today() : new Date(v + "T00:00:00");
    changed();
    toast("查看 " + L_.dateLabel(state.date) + " 的公休狀態");
  });
  $("#dateInput").addEventListener("change", e => {
    const v = e.target.value;
    if (!v) { state.date = today(); } else { const [y, m, d] = v.split("-").map(Number); state.date = new Date(y, m - 1, d); }
    changed();
    toast("查看 " + L_.dateLabel(state.date) + " 的公休狀態");
  });

  /* ---------------- 清單 ---------------- */
  /* 卡片標記分級（2026-12-07 美術改版，採用 ChatGPT 第二輪的修正）：
     紅＝這天去不了（公休、歇業）；黃褐＝要先安排或確認（可能公休、要訂位、建議訂位、店休要確認）；
     灰＝參考（排隊久、營業未確認）。卡片最多常駐 2 個，其餘收成「＋N」，完整注意事項在詳情頁。
     只標重大影響的規則不變（2026-12-03 使用者決定：要訂位、建議訂位、店休要確認、排隊久）。
     「營業未確認」和「店休要確認」意思重疊，同時出現時只留後者；
     神社寺院、自然公園，以及沒寫營業時間的街道地標，本來就沒有「營業」概念，不標營業未確認（2026-12-05 UI 評估 #3） */
  const CAUTION_TIER = { "要訂位": [1, "phone"], "建議訂位": [1, "phone"], "店休要確認": [1, "question"], "排隊久": [2, "people"] };
  const NO_HOURS_TRAITS = ["神社", "寺院", "自然", "公園"];   // 不太需要營業時間的性質：沒寫營業時間也不標「營業未確認」
  function badgeList(it, withClosed) {
    const out = [];
    const cautions = L_.majorCautions(it);
    const c = withClosed ? closedInfo(it) : null;
    const tr = L_.groupKind(it) === "food" ? [] : L_.traitsOf(it);
    const skipUnk = c && c.cls === "b-unk" && (cautions.includes("店休要確認") || tr.some(t => NO_HOURS_TRAITS.includes(t)) || (tr.includes("地標") && !it.hours));
    if (c && !skipUnk) {
      const text = c.text;
      out.push(c.cls === "b-closed" ? { tier: 0, cls: "b-closed", icon: "closed", text }
        : c.cls === "b-maybe" ? { tier: 1, cls: "b-maybe", icon: "closed", text }
        : { tier: 2, cls: "b-unk", icon: "question", text });
    }
    for (const l of cautions) {
      const [tier, icon] = CAUTION_TIER[l] || [1, "question"];
      out.push({ tier, cls: tier === 1 ? "b-note" : "b-info", icon, text: l, title: it.cautions });
    }
    return out.sort((a, b) => a.tier - b.tier);
  }
  function badgesHtml(list, max) {
    const shown = max ? list.slice(0, max) : list, rest = list.slice(shown.length);
    return shown.map(b => `<span class="badge ${b.cls}"${b.title ? ` title="${esc(b.title)}"` : ""}>${IC(b.icon)}${esc(b.text)}</span>`).join("")
      + (rest.length ? `<span class="badge b-more" title="${esc(rest.map(b => b.text).join("、"))}">＋${rest.length}</span>` : "");
  }
  function cautionBadges(it, max) { return badgesHtml(badgeList(it, false), max); }
  function statusBadges(it, max) { return badgesHtml(badgeList(it, true), max); }
  function cardHtml(it, ranks, withGo) {
    const c = closedInfo(it);
    const d = distOf(it);
    // 資訊層級（2026-12-07）：店名 → 狀態標記 → 地區、距離（較淡）
    const subs = [statusBadges(it, 2), `<span class="rg">${esc(L_.regionLabel(it))}</span>`];
    // 距離：太遠（30 km 以上）不在每張卡片上多佔一行；依距離排序時一律顯示（2026-12-05 UI 評估 #25）
    if (d != null && (d < 30000 || state.sort === "dist")) subs.push(`<span class="nowrap">${IC("pin")}${L_.fmtDistance(d)}</span>`);
    if (it.archived) subs.push(`<span class="badge b-arch">封存</span>`);
    // 社群熱推已經用右邊的「N 次提到」方塊表示，目標列不再重複寫（2026-12-05 UI 評估 #4）
    const goals = L_.goalList(it).filter(g => !L_.isHotGoal(g));
    return `<div class="card ${c && c.dim ? "dim" : ""}" data-id="${esc(it.id)}">
      ${cardIcon(it)}
      <div class="card-main">
        <div class="card-name">${esc(nameOf(it))}</div>
        <div class="card-sub">${subs.join("")}</div>
        ${goals.length ? `<div class="card-goals">${IC("target")}${goals.map(g => esc(g.name)).join("、")}</div>` : ""}
      </div>
      <div class="scores">${scoreBoxes(it, ranks)}</div>
      ${withGo ? `<a class="go-btn" href="${esc(L_.navUrl(it))}" target="_blank" rel="noopener" title="用 Google Maps 導航" aria-label="導航到 ${esc(nameOf(it))}" data-go>${IC("nav")}</a>` : ""}
    </div>`;
  }

  function renderList() {
    let list = filtered();
    const ranks = rankMap(list);
    let sort = state.sort;
    if (sort === "dist" && !state.me) sort = "type";
    if (sort === "dist") list.sort((a, b) => (distOf(a) ?? 1e12) - (distOf(b) ?? 1e12));
    else if (sort === "food") list.sort(foodCompare);
    else if (sort === "repeat") list.sort(repeatCompare);
    else if (sort === "rec") list.sort(recCompare);
    else list.sort(typeCompare);
    // 搜尋時名稱完全相符、開頭相符的排最前面，而且不分組（2026-12-07 第二次人格測試 C9：搜「岡山城」先出現岡山後楽園）
    if (state.q) {
      const qs = searchQs();
      const rank = it => {
        const ns = [it.name, it.name_clean].filter(Boolean).map(L_.norm);
        return ns.some(n => qs.includes(n)) ? 0 : ns.some(n => qs.some(q => n.startsWith(q))) ? 1 : ns.some(n => qs.some(q => n.includes(q))) ? 2 : 3;
      };
      const r = new Map(list.map(it => [it.id, rank(it)]));
      list = list.map((it, i) => [it, i]).sort((a, b) => r.get(a[0].id) - r.get(b[0].id) || a[1] - b[1]).map(x => x[0]);
    }

    const total = tripItems().filter(x => !x.archived).length;
    // 距離、社群熱推、餐飲分數排序不分組，最前面就是最近／最常被提到的／分數最高的（餐飲 2026-12-03 起）；搜尋中也不分組
    const grouped = sort !== "dist" && sort !== "repeat" && sort !== "food" && !state.q;
    const sortNote = state.sort === "dist"
      ? (state.me ? ` · 依直線距離 <button class="link-btn" data-relocate>${IC("pin")}更新位置</button>` : " · 取得位置中…（暫依類型排序）")
      : sort === "rec" ? " · 必去優先，再依餐飲分數"
      : sort === "food" ? " · 餐飲分數高→低（沒有評分的排最後）"
      : sort === "repeat" ? " · 社群熱推重複多→少（沒有重複的排最後）"
      : state.q ? " · 名稱符合的排前面"
      : " · 依地區分組、類型集中";
    const toggleAll = grouped && list.length ? ` · <button class="link-btn" data-expand="1">全部展開</button> <button class="link-btn" data-expand="0">全部收合</button>` : "";
    // 有篩選條件時直接在清單上方給「清除篩選」（篩選會一直保留，2026-12-03 測試 C12）
    const nf = activeFilterCount() + (state.f.must ? 1 : 0) + state.f.groups.length;
    const clr = nf ? ` · <button class="link-btn" data-clrf>${IC("close")}清除篩選（${nf}）</button>` : "";
    $("#listCount").innerHTML = `${list.length} 筆${list.length !== total ? `（共 ${total} 筆）` : ""}${clr}${sortNote}${toggleAll}`;

    if (!tripItems().length) {
      $("#list").innerHTML = emptyHtml("這個旅程還沒有地點。", `<button class="btn" data-pick>${IC("book")}從地點資料庫加入</button>`); return;
    }
    if (!list.length) { $("#list").innerHTML = emptyHtml("沒找到符合的地點。試試其他分類，或清除篩選、搜尋。"); return; }
    if (!grouped) { $("#list").innerHTML = list.map(it => cardHtml(it, ranks, true)).join(""); return; }

    /* 折疊清單（2026-11-14 使用者決定）：區域（區市）→ 車站 兩層，點標題展開／收合。
       區域、車站都依地點數多→少排；每個車站裡的地點依上面選的排序。
       展開狀態記在這台裝置；搜尋時全部展開，才看得到符合的地點。 */
    const munis = new Map();
    list.forEach(it => {
      const k = L_.regionKeys(it);
      if (!munis.has(k.muni)) munis.set(k.muni, { pref: k.r.pref, name: k.r.muni, n: 0, stations: new Map() });
      const m = munis.get(k.muni); m.n++;
      if (!m.stations.has(k.station)) m.stations.set(k.station, { name: k.r.station, items: [] });
      m.stations.get(k.station).items.push(it);
    });
    const byCount = (a, b) => b[1].n - a[1].n || a[1].name.localeCompare(b[1].name, "ja");
    const prefs = new Set([...munis.values()].map(m => m.pref));
    // 第一次看這個旅程的清單（還沒動過展開狀態）：區市預設展開，只有一個車站的區市連車站也展開，
    // 少點一層才看得到地點（2026-12-05 UI 評估 #8）。動過之後就照記下來的狀態
    const fresh = !listSeen();
    const isOpen = (k, dflt) => !!state.q || state.listOpen.has(state.trip + "|" + k) || (fresh && dflt);
    const typeHead = sort === "type";
    $("#list").innerHTML = [...munis.entries()].sort(byCount).map(([mk, m]) => {
      const stations = [...m.stations.entries()].map(([sk, s]) => [sk, Object.assign(s, { n: s.items.length })]).sort(byCount);
      const single = stations.length === 1;
      const stHtml = stations.map(([sk, s]) => {
        let lastG = null;
        const cards = s.items.map(it => {
          // 依類型排序時，類型換了就加一行小標，方便看出集中的區塊
          let head = "";
          if (typeHead) { const g = L_.GROUPS.find(x => x.id === L_.groupOf(it)); if (g && g.id !== lastG) { head = `<div class="lg-type">${IC(L_.GROUP_KEY[g.id])}${g.label}</div>`; lastG = g.id; } }
          return head + cardHtml(it, ranks, true);
        }).join("");
        return `<details class="lg lg-st" data-k="${esc(sk)}" ${isOpen(sk, single) ? "open" : ""}>
          <summary><span class="lg-name">${IC("station")}${esc(s.name)}</span><span class="lg-n">${s.n}</span></summary>${cards}</details>`;
      }).join("");
      return `<details class="lg lg-muni" data-k="${esc(mk)}" ${isOpen(mk, true) ? "open" : ""}>
        <summary><span class="lg-name">${esc(m.name)}</span>${prefs.size > 1 ? `<span class="lg-pref">${esc(m.pref)}</span>` : ""}<span class="lg-n">${m.n}</span></summary>
        <div class="lg-body">${stHtml}</div></details>`;
    }).join("");
  }
  function saveListOpen() { LS.set("tripapp.listopen.v1", [...state.listOpen]); }
  // 這個旅程的展開狀態動過了嗎（有任何一筆記錄就算）
  function listSeen() { const p = state.trip + "|"; return [...state.listOpen].some(k => k.startsWith(p)); }
  // 第一次動展開狀態時，先把預設展開的那些記下來，其他的才不會一起收起來
  function keepDefaultOpen() {
    if (listSeen()) return;
    state.listOpen.add(state.trip + "|__seen");
    $("#list").querySelectorAll(".lg[open]").forEach(d => state.listOpen.add(state.trip + "|" + d.dataset.k));
  }
  $("#list").addEventListener("click", e => {
    // 點區域／車站標題：瀏覽器會自己展開收合，這裡只記下狀態
    const sum = e.target.closest(".lg > summary");
    if (sum) {
      if (!state.q) keepDefaultOpen();
      const d = sum.parentElement, key = state.trip + "|" + d.dataset.k;
      setTimeout(() => { if (d.open) state.listOpen.add(key); else state.listOpen.delete(key); saveListOpen(); }, 0);
      return;
    }
    if (e.target.closest("[data-pick]")) { openPicker(); return; }
    if (e.target.closest("[data-go]")) return;   // 導航按鈕直接開 Google Maps
    const c = e.target.closest(".card"); if (c) openDetail(c.dataset.id);
  });
  $("#searchInput").addEventListener("input", e => { state.q = e.target.value.trim(); renderList(); });
  // 鍵盤使用者：頁面第一個 Tab 就是「跳到搜尋」（2026-12-07 第二次人格測試，GPT：電腦版要按約 41 次 Tab 才到搜尋框）
  $("#skipSearch").addEventListener("click", e => {
    e.preventDefault();
    if (overlay) hideOverlays(true);
    switchTab("list");
    $("#searchInput").focus();
  });
  $("#sortSel").addEventListener("change", e => {
    state.sort = e.target.value;
    persistUi(); renderList();
    // 選了依距離但還沒有位置：直接定位（不移動地圖）
    if (state.sort === "dist" && !state.me) locate({ fly: false });
  });
  $("#listCount").addEventListener("click", e => {
    if (e.target.closest("[data-relocate]")) { locate({ fly: false }); return; }
    if (e.target.closest("[data-clrf]")) { Object.assign(state.f, FILTER_DEFAULTS()); changed(); toast("已清除篩選"); return; }
    const b = e.target.closest("[data-expand]"); if (!b) return;
    // 全部展開／收合：只動這個旅程目前列出的區域與車站
    const open = b.dataset.expand === "1";
    state.listOpen.add(state.trip + "|__seen");
    $("#list").querySelectorAll(".lg").forEach(d => { const key = state.trip + "|" + d.dataset.k; if (open) state.listOpen.add(key); else state.listOpen.delete(key); });
    saveListOpen(); renderList();
  });

  /* ---------------- 地圖 ---------------- */
  let map = null, markerLayer = null, meLayer = null, fitted = false, centeredTrip = null, oneFingerZooming = false;
  function ensureMap() {
    if (map) return;
    const t = tripCfg();
    // 關掉圖磚淡入：瀏覽器在背景或省電時可能暫停動畫，圖磚會卡在半透明看不到
    map = L.map("map", { zoomControl: false, fadeAnimation: false }).setView(t.center, t.zoom);
    L.control.zoom({ position: "bottomright" }).addTo(map);
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);
    markerLayer = L.layerGroup().addTo(map);
    meLayer = L.layerGroup().addTo(map);
    // 點空白處取消選取；點兩下放大一級（Leaflet 內建）
    map.on("click", () => { if (state.sel) clearSel(); });
    oneFingerZoom(map);
    // 縮放後重新合併重疊的標記（單指拖曳縮放中先不重畫，放開後再畫）
    map.on("zoomend", () => { if (state.tab === "map" && !oneFingerZooming) renderMap(); });
    // 圖例（2026-12-05 UI 評估 #13）
    const lg = document.createElement("div");
    lg.className = "map-legend";
    lg.innerHTML = `<button class="map-legend-btn" aria-expanded="false">${IC("info")}圖例</button>
      <div class="map-legend-body" hidden>
        <div><span class="pin pin-good lg-pin">8</span><span class="pin pin-mid lg-pin">7.6</span><span class="pin pin-low lg-pin">7</span> 餐廳＝餐飲分數；綠＝目前列出的餐廳前 1/3、黃＝中間、灰＝後 1/3</div>
        <div><span class="pin sq pin-low lg-pin">${IC("shrine")}</span> 其他地點（圖示＝類型）</div>
        <div><span class="pin cluster lg-pin">5</span> 這附近有 5 個地點，點一下放大</div>
        <div>半透明＝「查看日期」那天公休；${IC("star", "fill")}＝必去；${IC("home")}＝住宿</div>
      </div>`;
    L.DomEvent.disableClickPropagation(lg);
    lg.querySelector("button").addEventListener("click", () => {
      const body = lg.querySelector(".map-legend-body"), b = lg.querySelector("button");
      body.hidden = !body.hidden; b.setAttribute("aria-expanded", String(!body.hidden));
    });
    $("#mapView").appendChild(lg);
  }
  function pinHtml(it, ranks) {
    const sel = it.id === state.sel ? " sel" : "";
    const c = closedInfo(it);
    const dim = c && c.dim ? " dim" : "";
    const must = it.must_go ? `<span class="must">${IC("star", "fill")}</span>` : "";
    // 圖示：餐廳＝數字是餐飲分數、顏色依餐飲分數排名；其他地點沒有分數，用類型圖示、灰色
    const s = it.is_food ? foodInfo(it, ranks) : { num: "—", tier: "low" };
    const num = s.num === "—" ? "?" : s.num;
    // 抹茶：抹茶色大圖示，右下角小圓是分數
    if (L_.isMatcha(it)) return `<div class="pin matcha${sel}${dim}">${IC("tea")}<span class="mscore pin-${s.tier}">${num}</span>${must}</div>`;
    if (it.is_food) return `<div class="pin pin-${s.tier}${sel}${dim}">${num}${must}</div>`;
    if (L_.isGinkgo(it)) return `<div class="pin ginkgo${sel}${dim}">${GINKGO_SVG}${must}</div>`;
    return `<div class="pin sq pin-${s.tier}${sel}${dim}">${IC(L_.iconKey(it))}${must}</div>`;
  }
  function renderMap() {
    ensureMap();
    markerLayer.clearLayers();
    const base = tripBase();
    if (base && Array.isArray(base.coord)) {
      // 住宿據點：固定顯示，不受篩選影響
      const icon = L.divIcon({ html: `<div class="pin base-pin">${IC("home")}</div>`, className: "", iconSize: [30, 30], iconAnchor: [15, 15] });
      L.marker(base.coord, { icon, title: "住宿：" + base.name, zIndexOffset: 700, keyboard: false }).addTo(markerLayer)
        .bindPopup(`<div class="ref-popup"><b>${IC("home")}住宿：${esc(base.name)}</b><div class="row"><a href="${esc(L_.navUrl(base))}" target="_blank" rel="noopener">${IC("nav")}導航</a>${base.maps_url ? `<a href="${esc(base.maps_url)}" target="_blank" rel="noopener">詳細資料</a>` : ""}</div></div>`, { offset: [0, -8] });
    }
    const list = filtered();
    const ranks = rankMap(list);
    const withCoord = list.filter(it => Array.isArray(it.coord) && it.coord.length === 2);
    // 重疊的標記合併成一個數字圓圈（街道層級 15 以上不合併；選取中的地點不合併）（2026-12-05 UI 評估 #13）
    const zoom = map.getZoom(), singles = [], clusters = [];
    withCoord.forEach(it => {
      if (zoom >= 15 || it.id === state.sel) { singles.push(it); return; }
      const p = map.project(it.coord, zoom);
      const g = clusters.find(g => Math.abs(g.p.x - p.x) < 30 && Math.abs(g.p.y - p.y) < 30);
      if (g) g.items.push(it); else clusters.push({ p, items: [it] });
    });
    clusters.filter(g => g.items.length === 1).forEach(g => singles.push(g.items[0]));
    singles.forEach(it => {
      const big = L_.isMatcha(it);
      const icon = L.divIcon({ html: pinHtml(it, ranks), className: "", iconSize: big ? [36, 36] : [28, 28], iconAnchor: big ? [18, 18] : [14, 14] });
      const mk = L.marker(it.coord, { icon, title: nameOf(it), zIndexOffset: it.id === state.sel ? 1000 : (it.must_go ? 500 : big ? 400 : 0), keyboard: false }).addTo(markerLayer);
      mk.on("click", ev => { L.DomEvent.stopPropagation(ev); if (state.sel === it.id) clearSel(); else selectOnMap(it.id); });
    });
    clusters.filter(g => g.items.length > 1).forEach(g => {
      const n = g.items.length, must = g.items.some(it => it.must_go) ? `<span class="must">${IC("star", "fill")}</span>` : "";
      const at = map.unproject(g.p, zoom);
      const icon = L.divIcon({ html: `<div class="pin cluster">${n}${must}</div>`, className: "", iconSize: [34, 34], iconAnchor: [17, 17] });
      const mk = L.marker(at, { icon, title: `${n} 個地點：${g.items.slice(0, 4).map(nameOf).join("、")}${n > 4 ? "…" : ""}`, zIndexOffset: 300, keyboard: false }).addTo(markerLayer);
      mk.on("click", ev => {
        L.DomEvent.stopPropagation(ev);
        const b = L.latLngBounds(g.items.map(it => it.coord));
        map.fitBounds(b, { padding: [50, 50], maxZoom: 16 });
        if (map.getZoom() === zoom) map.setView(at, Math.min(zoom + 2, 16));
      });
    });
    if (!fitted && withCoord.length) {
      // 初始範圍（2026-12-05 UI 評估 #13）：「查看日期」那天行程裡的地點；沒有的話用旅行中心 100 km 內的地點＋必去
      // （尾道、新見這類 60 km 外的區域也要看得到；福島這種遠點才排除）
      fitted = true;
      const dayPts = daySorted(ymd(state.date), "core").map(schedPlace).filter(it => it && Array.isArray(it.coord));
      const near = withCoord.filter(it => it.must_go || L_.distanceM(tripCfg().center, it.coord) < 100000);
      const pts = (dayPts.length ? dayPts : near.length ? near : withCoord).map(it => it.coord);
      map.fitBounds(L.latLngBounds(pts), { padding: [14, 14], maxZoom: 14 });
    } else if (!fitted && centeredTrip !== state.trip) {
      // 還沒有地點的旅程：先移到旅程的地圖中心（加了地點後再自動縮放）
      centeredTrip = state.trip;
      map.setView(tripCfg().center, tripCfg().zoom);
    }
    const missing = list.length - withCoord.length;
    let note = $("#mapView .map-note");
    if (!note) { note = document.createElement("div"); note.className = "map-note"; $("#mapView").appendChild(note); }
    note.textContent = missing ? `另有 ${missing} 筆沒有座標，只在清單顯示` : "";
    note.hidden = !missing || !!state.sel;
    // 地圖和清單用同一組篩選；有篩選時在地圖上方說清楚，可以一鍵清除（2026-12-07 第二次人格測試 C1）
    const fs = filterSummary();
    let mf = $("#mapView .map-filter");
    if (!mf) {
      mf = document.createElement("div"); mf.className = "map-filter"; $("#mapView").appendChild(mf);
      L.DomEvent.disableClickPropagation(mf);
      mf.addEventListener("click", e => {
        if (e.target.closest("[data-mf='clear']")) { clearAllFilters(); toast("已清除篩選，地圖顯示全部地點"); }
        else if (e.target.closest("[data-mf='edit']")) openFilter();
      });
    }
    mf.hidden = !fs.length;
    $("#mapView").classList.toggle("has-mf", !!fs.length);
    if (fs.length) mf.innerHTML = `<button class="mf-text" data-mf="edit">${IC("filter")}<span>只顯示：${esc(fs.join("、"))}</span></button><button class="mf-clear" data-mf="clear">清除</button>`;
    renderPeek();
  }
  // 目前的篩選條件，寫成一句話（地圖上方的提示用）
  function filterSummary() {
    const f = state.f, out = [];
    const last = k => k.split("／").pop();
    if (state.q) out.push(`搜尋「${state.q}」`);
    if (f.must) out.push("必去");
    f.groups.forEach(id => { const g = L_.GROUPS.find(x => x.id === id); const subs = g ? f.subs.filter(s => g.subs.includes(s)) : []; out.push(subs.length ? subs.join("・") : g ? g.label : id); });
    f.env.forEach(id => out.push((L_.ENV.find(e => e.id === id) || {}).label || id));
    f.traits.forEach(t => out.push(t));
    [...f.prefs.filter(p => !f.munis.some(m => m.startsWith(p + "／"))), ...f.munis.filter(m => !f.regions.some(r => r.startsWith(m + "／"))), ...f.regions].forEach(k => out.push(last(k)));
    f.goals.forEach(g => out.push("目標 " + g));
    f.tags.forEach(t => out.push("#" + t));
    if (f.minFood) out.push(`餐飲 ${f.minFood} 以上`);
    if (f.verify) out.push({ ok: "已驗證", partial: "部分驗證", warn: "未驗證" }[f.verify] || f.verify);
    if (f.hideClosed) out.push(`${L_.dateLabel(state.date)} 有開`);
    if (f.showArchived) out.push("含已封存");
    return out;
  }
  function clearAllFilters() {
    Object.assign(state.f, FILTER_DEFAULTS());
    state.q = ""; $("#searchInput").value = "";
    changed();
  }
  // 選取：標記放大＋光圈，地圖移過去並放大到至少 15 級（沿用舊版第 9 版的行為）
  function selectOnMap(id) {
    state.sel = id;
    renderMap();
    const it = getItem(id);
    if (it && it.coord) map.flyTo(it.coord, Math.max(map.getZoom(), 15), { duration: 0.6 });
  }
  function clearSel() { state.sel = null; renderMap(); }
  function renderPeek() {
    const el = $("#peek");
    const it = state.sel && getItem(state.sel);
    if (!it) { el.hidden = true; return; }
    el.hidden = false;
    el.innerHTML = cardHtml(it, rankMap(filtered()), false) +
      `<div class="peek-actions">
        <a class="btn primary" href="${esc(L_.navUrl(it))}" target="_blank" rel="noopener">${IC("nav")}導航</a>
        <button class="btn" data-act="detail">詳細資訊</button>
      </div>`;
  }
  $("#peek").addEventListener("click", e => {
    if (e.target.closest("a")) return;
    if (e.target.closest("[data-act='detail']") || e.target.closest(".card")) openDetail(state.sel);
  });

  /* 單指縮放（像 Google Maps）：點兩下，第二下按住不放上下拖。往下拖放大、往上拖縮小。
     只點兩下不拖，交給 Leaflet 內建的「點兩下放大一級」。 */
  function oneFingerZoom(m) {
    const el = m.getContainer();
    let lastTap = 0, lastX = 0, lastY = 0, g = null;
    el.addEventListener("touchstart", e => {
      if (e.touches.length !== 1) { if (g) finish(); return; }
      const t = e.touches[0], now = Date.now();
      if (now - lastTap < 300 && Math.hypot(t.clientX - lastX, t.clientY - lastY) < 40) {
        const r = el.getBoundingClientRect();
        const pt = L.point(t.clientX - r.left, t.clientY - r.top);
        g = { y: t.clientY, zoom: m.getZoom(), pt, ll: m.containerPointToLatLng(pt), moved: false };
        m.dragging.disable();   // 第二下按住時地圖不跟著移動
        lastTap = 0;
      } else { lastTap = now; lastX = t.clientX; lastY = t.clientY; }
    }, { passive: true, capture: true });   // capture：比 Leaflet 的拖曳先處理
    el.addEventListener("touchmove", e => {
      if (!g || e.touches.length !== 1) return;
      const dy = e.touches[0].clientY - g.y;
      if (!g.moved) {
        if (Math.abs(dy) < 8) return;
        g.moved = true; oneFingerZooming = true;
        m.doubleClickZoom.disable();
        m.options.zoomSnap = 0;   // 拖曳中連續縮放
      }
      e.preventDefault(); e.stopPropagation();
      const z = Math.max(m.getMinZoom(), Math.min(m.getMaxZoom(), g.zoom + dy / 120));
      // 手指按住的那一點固定不動。用 Leaflet 兩指縮放同樣的方式更新（_move + pinch），
      // 縮放中不會刪掉手指底下的圖磚，否則之後的觸控事件會收不到
      const half = m.getSize().divideBy(2);
      g.center = m.unproject(m.project(g.ll, z).subtract(g.pt.subtract(half)), z);
      g.z = z;
      if (!g.raf) g.raf = L.Util.requestAnimFrame(() => { if (g) { g.raf = 0; m._move(g.center, g.z, { pinch: true, round: false }); } });
    }, { passive: false, capture: true });
    function finish() {
      if (!g) return;
      const done = g;
      g = null;
      m.dragging.enable();
      if (!done.moved) return;
      if (done.raf) L.Util.cancelAnimFrame(done.raf);
      if (done.center) m._resetView(done.center, done.z);   // 結束：停在放開時的縮放程度
      m.options.zoomSnap = 1;
      oneFingerZooming = false;
      if (state.tab === "map") renderMap();
      // 放開後瀏覽器可能再送一次「點兩下」，稍等再恢復，避免又多放大一級
      setTimeout(() => m.doubleClickZoom.enable(), 350);
    }
    el.addEventListener("touchend", e => { if (!e.touches.length) finish(); }, { passive: true });
    el.addEventListener("touchcancel", finish, { passive: true });
  }

  /* 我的位置：按一次取得一次，不持續追蹤。地圖的 ◎、清單選「距離」排序、清單的「更新位置」都用這個 */
  let meMarker = null, meCircle = null, locating = false;
  function locate(opts) {
    const fly = !opts || opts.fly !== false;
    if (!navigator.geolocation) { toast("這個瀏覽器不支援定位"); return; }
    if (locating) return;
    locating = true;
    toast("取得位置中…");
    getPosition(pos => {
      locating = false;
      ensureMap();
      if (meMarker) { meLayer.removeLayer(meMarker); meLayer.removeLayer(meCircle); }
      meCircle = L.circle(state.me, { radius: pos.coords.accuracy, color: "#2b6cb0", weight: 1, fillOpacity: .08 }).addTo(meLayer);
      meMarker = L.marker(state.me, { icon: L.divIcon({ html: '<div class="me-dot"></div>', className: "", iconSize: [18, 18], iconAnchor: [9, 9] }), keyboard: false, zIndexOffset: 800 }).addTo(meLayer);
      if (fly) map.flyTo(state.me, Math.max(map.getZoom(), 15), { duration: 0.6 });
      $("#locateBtn").classList.add("on");
      toast(state.sort === "dist" ? "已更新位置，依距離排序" : "已取得位置；清單可依距離排序");
      if (state.tab === "list") renderList();
    }, err => {
      locating = false;
      toast(err.code === 1 ? "沒有定位權限，請在瀏覽器設定允許" : "無法取得位置，請稍後再試");
      if (state.sort === "dist" && !state.me) { state.sort = "type"; $("#sortSel").value = "type"; persistUi(); renderList(); }
    });
  }
  $("#locateBtn").addEventListener("click", () => locate());

  /* ---------------- 抽屜（篩選／詳情）與返回鍵 ---------------- */
  let overlay = null;
  const OVERLAYS = ["filter", "detail", "trip", "pick", "sched", "tool", "day"];   // 各有 #xxxBackdrop 與 #xxxSheet
  function showOverlay(name) {
    hideOverlays(true);
    overlay = name;
    $("#" + name + "Backdrop").hidden = false;
    $("#" + name + "Sheet").hidden = false;
    if (!(history.state && history.state.ov)) history.pushState({ ov: 1 }, "");
  }
  function hideOverlays(keepHistory) {
    OVERLAYS.forEach(n => { $("#" + n + "Backdrop").hidden = true; $("#" + n + "Sheet").hidden = true; });
    if (overlay === "detail") state.detail = null;
    overlay = null;
    if (!keepHistory && history.state && history.state.ov) history.back();
  }
  function closeOverlay() { if (history.state && history.state.ov) history.back(); else hideOverlays(true); }
  window.addEventListener("popstate", () => { if (hidePhotoViewer()) return; if (overlay) hideOverlays(true); });
  OVERLAYS.forEach(n => $("#" + n + "Backdrop").addEventListener("click", closeOverlay));
  document.addEventListener("keydown", e => { if (e.key === "Escape" && (overlay || !photoViewer.hidden)) closeOverlay(); });

  /* ---------------- 照片：放大看、自己上傳（2026-12-27） ---------------- */
  // 放大看：多推一層瀏覽紀錄，按返回鍵只關照片，詳情還在
  const photoViewer = document.createElement("div");
  photoViewer.className = "photo-viewer"; photoViewer.hidden = true;
  photoViewer.setAttribute("role", "dialog"); photoViewer.setAttribute("aria-modal", "true"); photoViewer.setAttribute("aria-label", "照片");
  document.body.appendChild(photoViewer);
  photoViewer.addEventListener("click", () => closeOverlay());
  function showPhotoViewer(src, alt) {
    photoViewer.innerHTML = `<button class="icon-btn" aria-label="關閉照片">${IC("close")}</button><img src="${esc(src)}" alt="${esc(alt)}">`;
    photoViewer.hidden = false;
    history.pushState({ ov: 1 }, "");
    photoViewer.querySelector("button").focus();
  }
  function hidePhotoViewer() {
    if (photoViewer.hidden) return false;
    photoViewer.hidden = true; photoViewer.innerHTML = "";
    return true;
  }
  // 選檔欄位放在詳情外面：選照片時詳情可能因為同步而重畫
  const photoInput = document.createElement("input");
  photoInput.type = "file"; photoInput.accept = "image/*"; photoInput.multiple = true; photoInput.hidden = true; photoInput.id = "photoInput";
  document.body.appendChild(photoInput);
  let photoTarget = null, photoBusy = null, photoToEnd = false;   // photoBusy：{ id, n, total }
  // 縮到長邊 1600、轉成 JPG；重畫一次也會去掉照片裡的拍攝地點
  function shrinkPhoto(file) {
    return new Promise((ok, fail) => {
      const src = URL.createObjectURL(file), img = new Image();
      img.onload = () => {
        const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
        const c = document.createElement("canvas");
        c.width = Math.max(1, Math.round(img.naturalWidth * k)); c.height = Math.max(1, Math.round(img.naturalHeight * k));
        const g = c.getContext("2d");
        g.fillStyle = "#fff"; g.fillRect(0, 0, c.width, c.height);
        g.drawImage(img, 0, 0, c.width, c.height);
        URL.revokeObjectURL(src);
        c.toBlob(b => b ? ok(b) : fail(new Error("轉檔失敗")), "image/jpeg", .82);
      };
      img.onerror = () => { URL.revokeObjectURL(src); fail(new Error("無法讀取圖片")); };
      img.src = src;
    });
  }
  photoInput.addEventListener("change", async () => {
    const files = [...photoInput.files], id = photoTarget;
    photoInput.value = "";
    if (!files.length || !id || photoBusy) return;
    let done = 0;
    for (const [i, f] of files.entries()) {
      photoBusy = { id, n: i + 1, total: files.length };
      if (state.detail === id) renderDetail();
      try {
        const photo = await window.Store.uploadPhoto(id, await shrinkPhoto(f));
        window.Store.editPhotos(id, list => list.concat([photo]));
        done++;
      } catch (e) { console.warn(e); }
    }
    photoBusy = null;
    if (state.detail === id) { photoToEnd = done > 0; renderDetail(); photoToEnd = false; }
    const bad = files.length - done;
    toast(!bad ? `已新增 ${done} 張照片` : `${done ? `已新增 ${done} 張，` : ""}${bad} 張沒有成功（檔案讀不到或網路中斷）`);
  });

  /* ---------------- 篩選 ---------------- */
  function filterHtml(inSheet) {
    const items = tripItems();
    const f = state.f;
    const uniq = arr => [...new Set(arr)].filter(Boolean).sort((a, b) => a.localeCompare(b, "zh-Hant"));
    const tags = uniq(items.flatMap(it => it.tags || []));
    // 目標：依地點數多→少，標上筆數（任一個目標符合就列出）
    const goalCount = {};
    items.filter(it => !it.archived || f.showArchived).forEach(it => L_.goalList(it).forEach(g => { goalCount[g.name] = (goalCount[g.name] || 0) + 1; }));
    const goals = Object.keys(goalCount).sort((a, b) => goalCount[b] - goalCount[a] || a.localeCompare(b, "zh-Hant"));
    const chip = (kind, v, label, on, extra, ic) => `<button class="chip ${on ? "on" : ""}" data-f="${kind}" data-v="${esc(v)}" ${extra || ""}>${ic ? IC(ic) : ""}${esc(label)}</button>`;
    // 地區三層：都道府縣 → 選了才展開區市 → 選了區市才展開車站；都依地點數多→少排列，標上筆數
    const visible = items.filter(it => !it.archived || f.showArchived);
    const countBy = (keyFn, filterFn) => {
      const c = {}; visible.filter(filterFn || (() => true)).forEach(it => { const k = keyFn(L_.regionKeys(it)); c[k] = (c[k] || 0) + 1; });
      return Object.keys(c).sort((a, b) => c[b] - c[a] || a.localeCompare(b, "ja")).map(k => [k, c[k]]);
    };
    const last = k => k.split("／").pop();
    const regionHtml = countBy(k => k.pref).map(([pref, n]) => {
      const open = f.prefs.includes(pref);
      const munis = open ? countBy(k => k.muni, it => L_.regionKeys(it).pref === pref) : [];
      return `<div class="cat-group">${chip("prefs", pref, `${pref} ${n}`, open)}
        ${open ? `<div class="cat-subs">${munis.map(([muni, m]) => {
          const mOpen = f.munis.includes(muni);
          const stations = mOpen ? countBy(k => k.station, it => L_.regionKeys(it).muni === muni) : [];
          return `<div class="region-muni">${chip("munis", muni, `${last(muni)} ${m}`, mOpen)}
            ${mOpen ? `<div class="chips region-stations">${stations.map(([st, s]) => chip("regions", st, `${last(st)} ${s}`, f.regions.includes(st))).join("")}</div>` : ""}</div>`;
        }).join("")}</div>` : ""}
      </div>`;
    }).join("");
    // 行動一列；用餐底下是資料裡實際有的業態（2026-12-07 分類改版）
    const catHtml = L_.GROUPS.filter(g => items.some(it => L_.actsOf(it).includes(g.id))).map(g => {
      const present = g.subs.filter(s => items.some(it => L_.foodType(it) === s));
      return `<div class="cat-group">
        ${chip("groups", g.id, g.label, f.groups.includes(g.id), "", L_.GROUP_KEY[g.id])}
        <div class="chips cat-subs">${present.map(s => chip("subs", s, s, f.subs.includes(s), `data-g="${g.id}"`)).join("")}</div>
      </div>`;
    }).join("");
    // 景點性質：資料裡有的才列，標上筆數
    const traitHtml = L_.TRAITS.map(t => [t, visible.filter(it => L_.traitsOf(it).includes(t)).length]).filter(([, n]) => n)
      .map(([t, n]) => chip("traits", t, `${t} ${n}`, f.traits.includes(t))).join("");
    const sw = (key, label) => `<div class="f-row"><span>${label}</span><label class="switch"><input type="checkbox" role="switch" aria-label="${label}" data-sw="${key}" ${f[key] ? "checked" : ""}><span></span></label></div>`;
    // 旅程的每一天直接列出來，不用從日曆滑（2026-12-03 測試 C5）
    const days = tripDays("all");
    const dayChips = days.length ? `<div class="chips day-chips">${days.map(d => {
      const dt = new Date(d + "T00:00:00");
      return `<button class="chip ${L_.sameDay(dt, state.date) ? "on" : ""}" data-f="day" data-v="${d}">${esc(L_.dateLabel(dt))}</button>`;
    }).join("")}</div>` : "";
    const count = filtered().length;
    return `
      <div class="sheet-head"><h2>篩選</h2><button class="icon-btn" data-close aria-label="關閉">${IC("close")}</button></div>
      <div class="f-sec">
        <div class="f-title">日期與營業<button data-f="today">回到今天</button></div>
        <div class="f-row"><span>查看日期</span><button class="chip" data-f="date">${IC("calendar")}${esc(L_.dateLabel(state.date))}</button></div>
        ${dayChips}
        ${sw("hideClosed", "隱藏這天公休的地點")}
        ${tipsHtml(["公休只依資料裡寫得明確的規則判斷。", "寫法模糊的標示「可能公休」，不會被隱藏。"])}
      </div>
      <div class="f-sec">
        ${sw("must", "只看必去")}
        ${sw("showArchived", "顯示已封存")}
      </div>
      ${goals.length ? `<div class="f-sec">
        <div class="f-title"><span>${IC("target")}目標</span>${f.goals.length ? '<button data-f="clr-goals">清除</button>' : ""}</div>
        <div class="chips">${goals.map(g => chip("goals", g, `${g} ${goalCount[g]}`, f.goals.includes(g))).join("")}</div>
      </div>` : ""}
      <div class="f-sec">
        <div class="f-title">想做什麼${f.groups.length || f.subs.length ? '<button data-f="clr-cats">清除</button>' : ""}</div>
        ${catHtml}
      </div>
      <div class="f-sec">
        <div class="f-title">室內／戶外${f.env.length ? '<button data-f="clr-env">清除</button>' : ""}</div>
        <div class="chips">${L_.ENV.map(e => chip("env", e.id, `${e.label} ${visible.filter(it => L_.envIds(it).includes(e.id)).length}`, f.env.includes(e.id), "", e.id === "in" ? "store" : "park")).join("")}</div>
      </div>
      ${traitHtml ? `<div class="f-sec">
        <div class="f-title">景點性質${f.traits.length ? '<button data-f="clr-traits">清除</button>' : ""}</div>
        <div class="chips">${traitHtml}</div>
      </div>` : ""}
      <div class="f-sec">
        <div class="f-title">地區（縣市 › 區市 › 車站）${f.prefs.length || f.munis.length || f.regions.length ? '<button data-f="clr-regions">清除</button>' : ""}</div>
        ${regionHtml}
      </div>
      <div class="f-sec">
        <div class="f-row"><span>餐飲分數至少<small class="small">（只列有評分的餐廳）</small></span><select data-sel="minFood">
          <option value="">不限</option>${[8, 7.5, 7, 6.5, 4].map(n => `<option value="${n}" ${String(f.minFood) === String(n) ? "selected" : ""}>${n}</option>`).join("")}
        </select></div>
        <div class="f-row"><span>驗證等級</span><select data-sel="verify">
          <option value="">不限</option>
          <option value="ok" ${f.verify === "ok" ? "selected" : ""}>已驗證</option>
          <option value="partial" ${f.verify === "partial" ? "selected" : ""}>部分驗證</option>
          <option value="warn" ${f.verify === "warn" ? "selected" : ""}>未驗證／有疑慮</option>
        </select></div>
      </div>
      <details class="more" ${f.tags.length ? "open" : ""}><summary>標籤${f.tags.length ? `（已選 ${f.tags.length}）` : ""}</summary>
        <div class="chips" style="margin-top:8px">${tags.map(t => chip("tags", t, t, f.tags.includes(t))).join("")}</div>
      </details>
      <div class="sheet-foot">
        <button class="btn" data-f="reset">全部清除</button>
        ${inSheet ? `<button class="btn primary" data-close>顯示 ${count} 筆</button>` : `<span class="small" style="align-self:center">${count} 筆符合</span>`}
      </div>`;
  }
  function bindFilter(root) {
    root.onclick = e => {
      if (e.target.closest("[data-close]")) { closeOverlay(); return; }
      const b = e.target.closest("[data-f]"); if (!b) return;
      const k = b.dataset.f;
      if (k === "date") { openNativeDate(); return; }
      if (k === "today") state.date = today();
      else if (k === "day") state.date = new Date(b.dataset.v + "T00:00:00");
      else if (k === "reset") Object.assign(state.f, FILTER_DEFAULTS());
      else if (k === "clr-regions") { state.f.prefs = []; state.f.munis = []; state.f.regions = []; }
      else if (k === "clr-cats") { state.f.groups = []; state.f.subs = []; }
      else if (k === "clr-goals") state.f.goals = [];
      else if (k === "clr-env") state.f.env = [];
      else if (k === "clr-traits") state.f.traits = [];
      else if (k === "subs") {
        // 選細類時一併選它的大類；細類全取消時大類維持選取
        toggleIn(state.f.subs, b.dataset.v);
        if (state.f.subs.includes(b.dataset.v) && !state.f.groups.includes(b.dataset.g)) state.f.groups.push(b.dataset.g);
      } else if (k === "prefs" || k === "munis") {
        // 取消上層時，連同它底下已選的區市／車站一起取消
        const v = b.dataset.v;
        toggleIn(state.f[k], v);
        if (!state.f[k].includes(v)) {
          if (k === "prefs") state.f.munis = state.f.munis.filter(m => !m.startsWith(v + "／"));
          state.f.regions = state.f.regions.filter(s => !s.startsWith(v + "／"));
        }
      } else if (k === "groups") {
        // 取消大類時，連同它底下的細類一起取消
        toggleIn(state.f.groups, b.dataset.v);
        if (!state.f.groups.includes(b.dataset.v)) {
          const g = L_.GROUPS.find(x => x.id === b.dataset.v);
          state.f.subs = state.f.subs.filter(s => !g.subs.includes(s));
        }
      }
      else toggleIn(state.f[k], b.dataset.v);
      changed();
    };
    root.onchange = e => {
      const t = e.target;
      if (t.dataset.sw) state.f[t.dataset.sw] = t.checked;
      if (t.dataset.sel) state.f[t.dataset.sel] = t.value;
      changed();
    };
  }
  function renderFilters() {
    const side = $("#sidebar");
    if (getComputedStyle(side).display !== "none") { side.innerHTML = filterHtml(false); bindFilter(side); }
    if (overlay === "filter") {
      const sh = $("#filterSheet"); const st = sh.scrollTop;
      sh.innerHTML = filterHtml(true); bindFilter(sh); sh.scrollTop = st;
    }
  }
  function openFilter() { showOverlay("filter"); renderFilters(); $("#filterSheet").scrollTop = 0; }

  /* ---------------- 詳情 ---------------- */
  /* 特色（highlights）：一行一點，開頭 1️⃣ 2️⃣ …，最後一行是來源（2026-11-22 格式）。
     排成條列：編號固定在左邊、換行時文字對齊（不會跑到編號底下）；來源那行調淡（2026-12-07 排版調整） */
  /* 文字減負（2026-12-07 文字密度整合）：
     - 括號（多半是來源、補充說明）調淡
     - times：營業時間的時段（10:00–19:00）加粗；括號裡的時間（最後點餐等）維持淡色
     - lead：「御守：…」這種開頭的短詞加粗 */
  const TIME_RANGE = /\d{1,2}:\d{2}\s*[–—〜~～\-－]\s*\d{1,2}(?::\d{2})?/g;
  function richText(v, opt) {
    let s = String(v || ""), lead = "";
    if (opt && opt.lead) {
      const m = s.match(/^([^：:，、。（）()\s]{1,10})：/);
      if (m) { lead = `<b class="hl-lead">${esc(m[1])}</b>：`; s = s.slice(m[0].length); }
    }
    return lead + s.split(/(（[^（）]*）|\([^()]*\))/).map((p, i) => {
      if (i % 2) return `<span class="paren">${escIc(p)}</span>`;
      const h = escIc(p);
      return opt && opt.times ? h.replace(TIME_RANGE, t => `<b class="tm">${t}</b>`) : h;
    }).join("");
  }
  /* 特色（highlights）：一行一點，開頭 1️⃣ 2️⃣ …，最後一行是來源（2026-11-22 格式）。
     排成條列：編號固定在左邊、換行時文字對齊。
     2026-12-07：來源收成「來源 ▸」點開才看；6 點以上先顯示 4 點，其餘點「再看 N 點」 */
  function highlightsHtml(text) {
    const lines = String(text || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const items = []; let src = "";
    // 收起來時也要先看到的點（2026-12-07 第二次人格測試 C5：吉備津神社的御守價格在第 5 點，被收起來，GPT 以為沒有）
    const KEY = /^(?:御守|お守り|御朱印|授與品|授与品|招牌|必點|必吃|推薦)/;
    for (const line of lines) {
      const m = line.match(/^(?:(\d{1,2})️?⃣|(\u{1F51F})|(\d{1,2})[.、)）])\s*/u);
      if (m) {
        const body = line.slice(m[0].length);
        items.push({ key: KEY.test(body), html: `<li><span class="hl-n">${m[1] || (m[2] ? "10" : m[3])}</span><span>${richText(body, { lead: true })}</span></li>` });
      }
      else if (/^[（(]?(?:來源|出處|source)/i.test(line)) src += `<div>${esc(line.replace(/^[（(]\s*/, "").replace(/[）)]\s*$/, "").replace(/^(?:來源|出處|source)\s*[:：]\s*/i, ""))}</div>`;
      else items.push({ key: false, html: `<li class="hl-plain"><span>${richText(line)}</span></li>` });
    }
    const SHOW = 4, FOLD_AT = 6;
    const ol = list => `<ol class="hl-list">${list.map(x => x.html).join("")}</ol>`;
    let html = "";
    if (items.length >= FOLD_AT) {
      // 先放重點（御守、御朱印…），剩下的名額照順序補；顯示時維持原本的順序和編號
      const keys = items.filter(x => x.key).slice(0, SHOW);
      const pick = new Set(keys.concat(items.filter(x => !x.key).slice(0, SHOW - keys.length)));
      const shown = items.filter(x => pick.has(x)), rest = items.filter(x => !pick.has(x));
      html = ol(shown) + `<details class="hl-more"><summary>再看 ${rest.length} 點</summary>${ol(rest)}</details>`;
    }
    else if (items.length) html = ol(items);
    return html + (src ? `<details class="hl-src"><summary>來源</summary>${src}</details>` : "");
  }
  function openDetail(id) {
    if (!getItem(id)) return;
    showOverlay("detail");
    state.detail = id;
    renderDetail();
    $("#detailSheet").scrollTop = 0;
  }
  function renderDetail() {
    const it = state.detail && getItem(state.detail);
    const sh = $("#detailSheet");
    if (!it) return;
    // 正在編輯欄位時不要重畫（避免打字到一半被雲端更新打斷）
    if (sh.contains(document.activeElement) && /INPUT|TEXTAREA/.test(document.activeElement.tagName)) return;
    const st = sh.scrollTop;
    // 照片列滑到哪裡也要記住；剛新增照片時（photoToEnd）改捲到最後一張
    const oldStrip = sh.querySelector(".photos"), stripX = oldStrip && sh.dataset.pid === it.id ? oldStrip.scrollLeft : 0;
    // 同一個地點重畫時保留展開狀態；換成另一個地點就全部收起來
    const openState = sh.dataset.pid === it.id ? [...sh.querySelectorAll("details")].map(d => d.open) : [];
    sh.dataset.pid = it.id;
    const c = closedInfo(it);
    const food = L_.comboScore(it);
    const gm = it.gm_score != null ? `Google ${it.gm_score}` : null;
    const tb = it.tabelog_score != null ? `Tabelog ${it.tabelog_score}` : null;
    // 分數只保留餐飲分數（2026-11-22）；非餐飲類不顯示分數區塊
    // 重複分數（2026-11-27）：目標「社群熱推」的次數，每重複一次 1 分
    const rep = L_.repeatScore(it);
    // 分數縮成一行一項（2026-12-07 文字密度整合）
    const scoreLine = [
      it.is_food
        ? `<div>餐飲 <b class="d-num">${food ?? "—"}</b><span class="paren">${gm || tb ? `（${[gm, tb].filter(Boolean).join(" ＋ ")}）` : "（沒有評分）"}</span></div>`
        : "",
      // 自己又看到一次推薦就按 ＋1（2026-12-07 使用者決定：當作自己操作的一部分，Claude 整理來源時也照樣記）
      `<div class="d-hot">${rep != null ? `社群熱推 <b class="d-num">${rep + 1}</b> 次<span class="paren">（重複分數 +${rep}）</span>`
        : L_.mentionCount(it) ? `社群熱推 <b class="d-num">${L_.mentionCount(it)}</b> 次` : `<span class="small">又看到別人推薦？</span>`}<button class="hot-plus" data-act="hot-plus">${IC("hot")}＋1</button></div>`,
      // 期待度（2026-12-08 恢復）：只有普通／高，不計分；高的在推薦排前面
      `<div class="d-expect"><span>期待度</span><span class="seg" role="group" aria-label="期待度">${[["普通", false], ["高", true]].map(([t, v]) =>
        `<button type="button" class="${L_.isExpectHigh(it) === v ? "on" : ""}" data-act="expect" data-v="${v}" aria-pressed="${L_.isExpectHigh(it) === v}">${t}</button>`).join("")}</span><span class="small">高＝推薦時排前面</span></div>`
    ].join("");
    // 目標：只是清單，不計分（2026-11-22）。2026-12-07 改成一排小標籤，按「＋ 新增」才出現輸入框
    const goals = L_.goalList(it);
    const kindLabel = g => ({ eat: "吃", buy: "買", go: "去" })[L_.goalKind(g, it)];
    const goalChips = goals.map(g => `<span class="goal goal-chip">${L_.isHotGoal(g) ? "" : `<button class="goal-kind-btn" data-goal-kind="${esc(g.name)}" title="分類：點一下切換要吃的／要買的／要去的">${kindLabel(g)}</button>`}${g.done ? `<span title="已完成">${IC("check")}</span>` : ""}<span class="goal-name">${esc(g.name)}</span><button class="goal-del" data-goal-del="${esc(g.name)}" aria-label="移除目標 ${esc(g.name)}">${IC("close")}</button></span>`).join("");
    const goalOptions = [...new Set(tripItems().flatMap(x => L_.goalList(x).map(g => g.name)))].filter(n => !goals.some(g => g.name === n));
    // 「查看日期」那天的公休狀態放在「營業」那一塊（2026-12-07），上方只留必去、封存、驗證
    const badges = [
      it.must_go ? `<span class="badge b-must">${IC("star", "fill")}必去</span>` : "",
      L_.isExpectHigh(it) ? `<span class="badge b-expect">${IC("sparkle")}期待度高</span>` : "",
      it.archived ? '<span class="badge b-arch">已封存</span>' : "",
      { ok: `<span class="vlv v-ok">${IC("verified")}已驗證</span>`, partial: `<span class="vlv v-partial">${IC("partial")}部分驗證</span>`, warn: `<span class="vlv v-warn">${IC("unverified")}未驗證／有疑慮</span>`, none: "" }[L_.verifyLevel(it.verify)]
    ].filter(Boolean).join(" ");
    // 有開也要說（2026-12-07 第二次人格測試 C12）：只有公休規則寫得明確、判斷這天有開時才顯示
    const openDay = !c && L_.closedOn(it, state.date).level === "open";
    const closedBadge = c ? `<span class="badge ${c.cls}">${IC(c.cls === "b-unk" ? "question" : "closed")}${esc(c.text)}</span>`
      : openDay ? `<span class="badge b-open">${IC("check")}${esc(dayWord())}有開</span>` : "";
    const env = L_.envOf(it);
    const envText = env.ids.map(id => L_.ENV.find(e => e.id === id).label).join("・");
    // 圖片：網址型直接從來源網站讀取（不複製檔案）；storage 型是使用者提供、放在 Supabase 私人空間的圖，
    // 登入後才取得臨時網址。讀不到就整張隱藏
    const photos = (Array.isArray(it.photos) ? it.photos : []).filter(p => p && (p.url || p.storage));
    const busy = photoBusy && photoBusy.id === it.id;
    const photoHtml = (photos.length ? `<div class="photos">${photos.map(p => `
      <figure class="photo">
        <button class="photo-open" data-act="photo-view" aria-label="放大看照片"><img ${p.url ? `src="${esc(p.url)}"` : `data-storage="${esc(p.storage)}"`} alt="${esc(nameOf(it))}" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('figure').remove()"></button>
        ${p.source === "user" && !p.page ? `<button class="photo-del" data-act="photo-del" data-key="${esc(p.storage || p.url)}" aria-label="移除這張照片">${IC("close")}</button>` : ""}
        <figcaption><span class="ph-role">${p.source === "user" ? "我的照片" : p.role === "ext" ? "外觀" : "代表"}</span>
          ${p.page ? `<a href="${esc(p.page)}" target="_blank" rel="noopener">${esc(p.credit || "來源")}</a>` : esc(p.credit || "")}${p.license ? " · " + esc(p.license) : ""}</figcaption>
      </figure>`).join("")}</div>` : "")
      + `<button class="photo-add" data-act="photo-add"${busy ? " disabled" : ""}>${IC("camera")}${busy ? `上傳中 ${photoBusy.n}／${photoBusy.total}…` : "新增照片"}</button>`;
    // Google Maps 店家詳細資料（評論、照片、營業時間）：有查證時存的地點連結就用它，沒有就用名稱＋地址搜尋
    const placeUrl = it.maps_url || L_.mapsUrl(it);
    /* 分類（2026-12-07 改版）：大類「景點／餐廳」；餐廳選一個業態；景點的行動、性質可以複選；室內／戶外所有地點都能改。
       點一下就存（data-cls） */
    const kind = L_.groupKind(it), ft = L_.foodType(it), acts = L_.actsOf(it), traits = L_.traitsOf(it);
    const envSet = L_.ENV.filter(e => (it.traits || []).includes(e.label)).map(e => e.label);
    const cc = (k, v, on, label) => `<button class="chip ${on ? "on" : ""}" data-cls="${k}" data-v="${esc(v)}" aria-pressed="${on}">${esc(label || v)}</button>`;
    const categoryField = () => `<div class="field cls-edit"><label>分類${it.class_src ? '<span class="paren">（AI暫填，改過就算你的）</span>' : ""}</label>
      <div class="chips">${L_.MAIN.map(m => cc("main", m, (m === "餐廳") === (kind === "food"))).join("")}</div>
      ${kind === "food"
        ? `<div class="cls-row"><span class="d-sub">業態</span><div class="chips">${L_.FOOD_TYPES.map(t => cc("food", t, t === ft)).join("")}</div></div>`
        : `<div class="cls-row"><span class="d-sub">行動</span><div class="chips">${["sight", "shop"].map(a => cc("act", L_.ACT_LABEL[a], acts.includes(a))).join("")}</div></div>
           <div class="cls-row"><span class="d-sub">性質</span><div class="chips">${L_.TRAITS.map(t => cc("trait", t, traits.includes(t))).join("")}</div></div>`}
      <div class="cls-row"><span class="d-sub">室內／戶外</span><div class="chips">${L_.ENV.map(e => cc("env", e.label, envSet.includes(e.label))).join("")}</div>
        ${envSet.length ? "" : `<div class="small">沒選＝自動判斷（目前：${esc(envText)}）</div>`}</div>
    </div>`;
    // 詳情上方的分類小標籤
    const clsChips = (kind === "food" ? ["餐廳", ft || "未分業態"] : [...acts.map(a => L_.ACT_LABEL[a]), ...traits])
      .map(t => `<span class="cls-chip">${esc(t)}</span>`).join("")
      + (envText ? `<span class="cls-chip env">${esc(envText)}${env.auto ? '<span class="paren">（自動）</span>' : ""}</span>` : "")
      + (it.class_src ? `<span class="paren">（${esc(it.class_src)}）</span>` : "");
    const field = (key, label, area) => `<div class="field"><label>${label}</label>${area
      ? `<textarea data-edit="${key}">${esc(it[key] || "")}</textarea>`
      : `<input data-edit="${key}" value="${esc(key === "tags" ? (it.tags || []).join("、") : (it[key] || ""))}">`}</div>`;

    sh.innerHTML = `
      <div class="sheet-head">
        <h2>${L_.isGinkgo(it) ? `<span class="ginkgo-inline">${GINKGO_SVG}</span>` : ""}${esc(nameOf(it))}</h2>
        <button class="icon-btn" data-close aria-label="關閉">${IC("close")}</button>
      </div>
      ${photoHtml}
      ${badges ? `<div class="status-line">${badges}</div>` : ""}
      ${it.region ? `<div class="d-meta">${esc(it.region.split("／").join(" › "))}</div>` : ""}
      <div class="d-class">${clsChips}</div>
      ${it.hours || it.closed || closedBadge ? `<div class="d-block d-hours">
        <div class="d-label">${IC("clock")}營業${closedBadge}</div>
        ${it.hours ? `<div class="d-text">${richText(it.hours, { times: true })}</div>` : ""}
        ${it.closed ? `<div class="d-text d-closed"><span class="d-sub">公休</span>${richText(it.closed)}</div>` : ""}
      </div>` : ""}
      ${it.highlights ? `<div class="d-block">
        <div class="d-label">${IC("sparkle")}特色</div>
        ${highlightsHtml(it.highlights)}
      </div>` : ""}
      ${it.cautions || it.user_notes ? `<div class="d-block">
        ${it.cautions ? `<div class="note-box caution"><b>${IC("warning")}注意事項</b>${escIc(it.cautions)}</div>` : ""}
        ${it.user_notes ? `<div class="note-box mine"><b>${IC("note")}我的備註</b>${esc(it.user_notes)}</div>` : ""}
      </div>` : ""}
      <div class="d-block d-goals">
        <div class="d-label">${IC("target")}目標</div>
        <div class="goal-chips">${goalChips || '<span class="small">（未設定）</span>'}<button class="goal-plus" data-act="goal-plus">＋ 新增</button></div>
        <input class="goal-add" data-edit="goal-add" list="goalOptions" placeholder="輸入目標（可用、分隔多個）" hidden>
        <datalist id="goalOptions">${goalOptions.map(n => `<option value="${esc(n)}">`).join("")}</datalist>
        ${scoreLine ? `<div class="d-score">${scoreLine}</div>` : ""}
      </div>
      <div class="d-block d-links">
        ${it.address ? `<div class="d-addr">${IC("pin")}${esc(it.address)}</div>` : ""}
        <a class="maps-link" href="${esc(placeUrl)}" target="_blank" rel="noopener">${IC("map")}Google Maps（評論・照片）</a>
        ${(Array.isArray(it.links) ? it.links : []).filter(l => l && /^https?:\/\//.test(l.url || "")).map(l => `<a class="maps-link" href="${esc(l.url)}" target="_blank" rel="noopener">${IC("external")}${esc(l.label || l.url)}</a>`).join("")}
        ${(it.tags || []).length ? `<div class="tags" style="margin-top:10px">${it.tags.map(t => `<span class="tag">${esc(t)}</span>`).join("")}</div>` : ""}
      </div>
      <details class="more"><summary>查證筆記與來源</summary>
        <div class="small">
          ${it.notes ? `<p>${IC("search")}${escIc(it.notes)}</p>` : ""}
          ${it.gm_note ? `<p>Google：${escIc(it.gm_note)}</p>` : ""}
          ${it.tabelog_note ? `<p>Tabelog：${escIc(it.tabelog_note)}</p>` : ""}
          ${it.verify ? `<p>驗證：${escIc(it.verify)}</p>` : ""}
          ${it.status ? `<p>狀態：${esc(it.status)}</p>` : ""}
          ${it.confidence ? `<p>可信度：${esc(it.confidence)}</p>` : ""}
          ${it.source ? `<p>資料來源：${esc(it.source)}</p>` : ""}
          ${it.archived && it.archive_reason ? `<p>封存原因：${esc(it.archive_reason)}（${esc(it.archive_date || "")}）</p>` : ""}
        </div>
      </details>
      <details class="more"><summary>${IC("edit")}編輯資料</summary>
        ${categoryField()}
        <div class="edit-grid">
          ${field("region", "地區（縣市／區市／車站）")}${field("tags", "標籤（用、分隔）")}
          ${field("hours", "營業時間")}${field("closed", "公休日")}${field("address", "地址")}
          ${field("highlights", "特色（御守、推薦料理等）", true)}
          ${field("user_notes", "備註（自己加註，例：需排隊）", true)}${field("cautions", "注意事項（只營業特定時段、需預約等）", true)}
          ${field("verify", "驗證等級")}${field("notes", "查證筆記（AI 查證紀錄）", true)}
        </div>
        <p class="small">改完離開欄位就會儲存。</p>
      </details>
      <div class="d-block">
        <button class="btn danger" style="width:100%" data-act="archive">${it.archived ? IC("unarchive") + "取消封存" : IC("archive") + "封存（不想去了）"}</button>
        <button class="btn" style="width:100%;margin-top:8px" data-act="untrip">從「${esc(tripCfg().name)}」移除（地點資料保留）</button>
      </div>
      <div class="d-bar">
        <a class="d-go" href="${esc(L_.navUrl(it))}" target="_blank" rel="noopener">${IC("nav")}導航</a>
        <button class="d-bb ${it.must_go ? "must-on" : ""}" data-act="must" aria-pressed="${it.must_go ? "true" : "false"}">${IC("star", it.must_go ? "fill" : "")}<span>必去</span></button>
        ${it.coord ? `<button class="d-bb" data-act="onmap">${IC("map")}<span>地圖</span></button>` : ""}
        <button class="d-bb" data-act="tosched">${IC("calendar")}<span>排行程</span></button>
      </div>`;
    sh.querySelectorAll("details").forEach((d, i) => { if (openState[i]) d.open = true; });
    sh.scrollTop = st;
    const strip = sh.querySelector(".photos");
    if (strip) strip.scrollLeft = photoToEnd ? strip.scrollWidth : stripX;
    // 私人空間的圖：向 Supabase 取臨時網址後再顯示；取不到（未登入、本機模式）就隱藏
    sh.querySelectorAll("img[data-storage]").forEach(img => {
      window.Store.photoUrl(img.dataset.storage).then(u => {
        if (u) img.src = u; else img.closest("figure") && img.closest("figure").remove();
      });
    });
  }
  $("#detailSheet").addEventListener("click", e => {
    const id = state.detail; const it = id && getItem(id);
    if (e.target.closest("[data-close]")) { closeOverlay(); return; }
    if (!it) return;
    const cl = e.target.closest("[data-cls]");
    if (cl) { editClass(it, cl.dataset.cls, cl.dataset.v); return; }
    // 目標分類：吃 → 買 → 去 → 吃（2026-12-21）
    const gk = e.target.closest("[data-goal-kind]");
    if (gk) {
      const ids = L_.GOAL_KINDS.map(k => k[0]);
      let label = "";
      const goals = L_.goalList(it).map(g => {
        if (g.name !== gk.dataset.goalKind) return g;
        const kind = ids[(ids.indexOf(L_.goalKind(g, it)) + 1) % ids.length];
        label = L_.GOAL_KINDS.find(k => k[0] === kind)[1];
        return Object.assign({}, g, { kind });
      });
      window.Store.patch(id, { goals });
      toast(`「${gk.dataset.goalKind}」改到${label}`);
      return;
    }
    const gd = e.target.closest("[data-goal-del]");
    if (gd) {
      // 先確認：刪掉「社群熱推」會連提到的次數一起消失（2026-12-05 UI 評估 #5）
      const g = L_.goalList(it).find(x => x.name === gd.dataset.goalDel);
      const extra = g && L_.isHotGoal(g) && L_.mentionCount(it) ? `\n提到的次數（${L_.mentionCount(it)} 次）也會一起刪掉，之後只能手動加回。` : "";
      if (!confirm(`移除目標「${gd.dataset.goalDel}」？${extra}`)) return;
      window.Store.patch(id, { goals: L_.goalList(it).filter(g => g.name !== gd.dataset.goalDel) });
      toast("已移除目標");
      return;
    }
    const a = e.target.closest("[data-act]"); if (!a) return;
    if (a.dataset.act === "goal-plus") {
      const inp = $("#detailSheet .goal-add");
      inp.hidden = false; a.hidden = true; inp.focus();
      return;
    }
    if (a.dataset.act === "hot-plus") {
      // 沒記過的地點：原本那次＋這次＝2 次。舊名稱「重複提及 ×N」一起換成「社群熱推」
      const n = Math.max(L_.mentionCount(it), 1) + 1;
      const rest = L_.goalList(it).filter(g => !L_.isHotGoal(g));
      window.Store.patch(id, { goals: rest.concat([{ name: L_.HOT_GOAL, n }]) });
      toast(`社群熱推記為 ${n} 次`);
      return;
    }
    if (a.dataset.act === "photo-view") { const im = a.querySelector("img"); if (im && im.currentSrc) showPhotoViewer(im.currentSrc, nameOf(it)); return; }
    if (a.dataset.act === "photo-add") {
      if (!window.Store.canUpload()) { toast("要連上網路並登入，才能新增照片"); return; }
      photoTarget = id; photoInput.click();
      return;
    }
    if (a.dataset.act === "photo-del") {
      if (!confirm("移除這張照片？")) return;
      window.Store.editPhotos(id, list => list.filter(p => (p.storage || p.url) !== a.dataset.key));
      toast("已移除照片");
      return;
    }
    if (a.dataset.act === "must") window.Store.patch(id, { must_go: !it.must_go });
    if (a.dataset.act === "expect") {
      const v = a.dataset.v === "true";
      if (L_.isExpectHigh(it) !== v) { window.Store.patch(id, { expect_high: v }); toast(v ? "期待度設為高：推薦時會排前面" : "期待度改回普通"); }
    }
    if (a.dataset.act === "onmap") { closeOverlay(); switchTab("map"); setTimeout(() => selectOnMap(id), 120); }
    // 從詳情直接排進行程（2026-12-05 UI 評估 #18）：日期預設「查看日期」，地點已選好
    if (a.dataset.act === "tosched") { hideOverlays(true); openSchedEdit(null, { poi_id: id }); return; }
    if (a.dataset.act === "untrip") {
      if (!confirm(`把「${nameOf(it)}」從「${tripCfg().name}」移除？\n查證過的地點資料會留在資料庫，之後可以再加回來；這次的目標、必去會清掉。`)) return;
      closeOverlay();
      window.Store.removeFromTrip(id);
      toast("已從這個旅程移除");
      return;
    }
    if (a.dataset.act === "archive") {
      if (it.archived) window.Store.patch(id, { archived: false });
      else {
        const reason = window.prompt("封存原因（例如：已歇業／評價普通／太遠／有更好的選擇）：", "");
        if (reason === null) return;
        window.Store.patch(id, { archived: true, archive_date: ymd(new Date()), archive_reason: reason || "未填寫原因" });
        toast("已封存；在篩選裡打開「顯示已封存」可以找回");
      }
    }
  });
  $("#detailSheet").addEventListener("change", e => {
    const t = e.target;
    const key = t.dataset.edit; if (!key || !state.detail) return;
    const fields = {};
    if (key === "tags") fields.tags = splitList(t.value);
    else if (key === "goal-add") {
      const cur = L_.goalList(getItem(state.detail));
      const add = [...new Set(splitList(t.value))].filter(s => s && !cur.some(g => g.name === s));
      t.value = ""; t.blur();
      if (!add.length) return;
      // 使用者規則（2026-10-19）：已預約的一律必去（2026-11-22 起目標不計分）
      const booked = add.some(n => n.startsWith("已預約"));
      fields.goals = cur.concat(add.map(name => ({ name })));
      if (booked) fields.must_go = true;
      window.Store.patch(state.detail, fields);
      toast(booked ? "已預約：設為必去" : "已新增目標");
      return;
    }
    else fields[key] = t.value;
    t.blur();
    window.Store.patch(state.detail, fields);
    toast("已儲存");
  });
  /* 改分類（2026-12-07）：舊格式的地點第一次改時，把目前自動對應的行動、性質寫進資料。
     使用者改過就把 class_src（AI暫填）清掉 */
  function editClass(it, k, v) {
    const kind = L_.groupKind(it);
    let acts = kind === "food" ? [] : L_.actsOf(it).map(a => L_.ACT_LABEL[a]);
    let traits = L_.traitsOf(it).concat(L_.ENV.map(e => e.label).filter(l => (it.traits || []).includes(l)));
    let category = kind === "food" ? "餐廳" + (L_.foodType(it) ? "／" + L_.foodType(it) : "") : "景點";
    const tog = (arr, x) => arr.includes(x) ? arr.filter(y => y !== x) : arr.concat([x]);
    if (k === "main") {
      if ((v === "餐廳") === (kind === "food")) return;
      category = v === "餐廳" ? "餐廳" : "景點";
      if (v === "景點" && !acts.length) acts = ["散步"];
      if (v === "餐廳") { acts = []; traits = traits.filter(t => L_.ENV.some(e => e.label === t)); }
    } else if (k === "food") category = "餐廳／" + v;
    else if (k === "act") {
      acts = tog(acts, v);
      if (!acts.length) { toast("至少要有一個行動"); return; }
    } else if (k === "trait" || k === "env") traits = tog(traits, v);
    window.Store.patch(it.id, Object.assign({ category, acts, traits, class_src: "" }, foodFields(category)));
    toast(k === "main" && v === "餐廳" ? "已改成餐廳，請再選業態" : "已儲存分類");
  }
  // 類型改了，餐飲判定與 GM／Tabelog 分級跟著重算
  function foodFields(category) {
    const it = getItem(state.detail);
    const is_food = L_.deriveIsFood(category);
    return { is_food, gm_tier: is_food ? L_.gmTierOf(it.gm_score) : null, tabelog_tier: is_food ? L_.tabelogTierOf(it.tabelog_score) : null };
  }

  /* ---------------- 旅程（切換／新增） ----------------
     每個旅程有自己的清單；目標、必去、封存只算在那個旅程。地點的查證資料所有旅程共用。 */
  $("#tripTitle").addEventListener("click", openTrips);
  function openTrips() { showOverlay("trip"); renderTrips(); }
  function tripCounts() {
    const c = {};
    window.Store.places().forEach(p => p.inTrips.forEach(t => { c[t] = (c[t] || 0) + 1; }));
    return c;
  }
  function renderTrips() {
    const S = window.Store, c = tripCounts();
    const ym = ymd(new Date()).slice(0, 7);
    $("#tripSheet").innerHTML = `
      <div class="sheet-head"><h2>旅程</h2><button class="icon-btn" data-close aria-label="關閉">${IC("close")}</button></div>
      ${tipsHtml(["每個旅程有自己的清單。", "目標、必去、封存只算在那個旅程。", "地點的查證資料所有旅程共用。"])}
      <div class="trip-list">${S.trips().map(t => `<button class="trip-row ${t.id === state.trip ? "on" : ""}" data-trip="${esc(t.id)}">
          <span class="trip-name">${esc(t.name)}</span><span class="small">${c[t.id] || 0} 個地點</span></button>`).join("")}</div>
      <form class="trip-new" id="tripNewForm">
        <div class="d-label">＋ 新增旅程（年月＋目的地）</div>
        <div class="trip-new-row">
          <input type="month" name="ym" value="${ym}" required aria-label="年月">
          <input name="dest" placeholder="目的地，例如：京都" required aria-label="目的地">
        </div>
        <button class="btn primary" type="submit">建立旅程</button>
        ${S.mode === "local" ? '<p class="small">本機模式：旅程只存在這個瀏覽器。</p>' : ""}
      </form>`;
  }
  $("#tripSheet").addEventListener("click", e => {
    if (e.target.closest("[data-close]")) { closeOverlay(); return; }
    const b = e.target.closest("[data-trip]"); if (!b) return;
    switchTrip(b.dataset.trip);
    closeOverlay();
  });
  $("#tripSheet").addEventListener("submit", async e => {
    e.preventDefault();
    const f = e.target, dest = f.dest.value.trim(), ym = f.ym.value;
    if (!dest || !/^\d{4}-\d{2}$/.test(ym)) return;
    const btn = f.querySelector("[type=submit]");
    btn.disabled = true; btn.textContent = "建立中…";
    const center = await geocodeDest(dest);
    const id = window.Store.addTrip({ dest, ym, center, zoom: center ? 11 : null });
    switchTrip(id);
    closeOverlay();
    toast(`已建立「${ym.replace("-", "/")} ${dest}」` + (center ? "" : "；查不到目的地位置，地圖先顯示全日本"));
  });
  // 目的地 → 地圖中心：國土地理院地址搜尋，優先選「縣＋城市名＋市」（例：岡山県岡山市），查不到就回 null
  async function geocodeDest(dest) {
    try {
      const r = await fetch("https://msearch.gsi.go.jp/address-search/AddressSearch?q=" + encodeURIComponent(dest));
      const list = await r.json();
      const safe = dest.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      const re = new RegExp("^(\\S+?[都道府県])?" + safe + "(市|区|町|村|都|道|府|県)?$");
      const hit = list.find(x => re.test(x.properties.title)) || list.find(x => x.properties.title.startsWith(dest));
      if (!hit) return null;
      const [lng, lat] = hit.geometry.coordinates;
      return [lat, lng];
    } catch (err) { return null; }
  }
  function switchTrip(id) {
    if (id === state.trip) return;
    state.trip = id; state.sel = null; fitted = false; centeredTrip = null;
    window.Store.setTrip(id);
    changed();
  }

  /* ---------------- 從地點資料庫加入 ----------------
     以前旅程查證過的地點直接加進這次旅程，不用重新查證；目標、必去從空白開始 */
  let pickQ = "";
  function openPicker() {
    showOverlay("pick");
    pickQ = "";
    $("#pickSheet").innerHTML = `
      <div class="sheet-head"><h2>從地點資料庫加入</h2><button class="icon-btn" data-close aria-label="關閉">${IC("close")}</button></div>
      <p class="small" id="pickNote"></p>
      <input class="pick-search" type="search" placeholder="搜尋名稱、地區、類型、地址…" data-pick-q>
      <div id="pickList"></div>`;
    renderPickList();
    $("#pickSheet").scrollTop = 0;
  }
  function renderPickList() {
    const S = window.Store;
    const names = new Map(S.trips().map(t => [t.id, t.name]));
    const q = L_.norm(pickQ);
    const all = S.places().filter(p => !p.inTrips.includes(state.trip));
    const list = all
      .filter(p => !q || L_.norm([p.name, p.name_clean, p.region, p.category, p.address, (p.tags || []).join(" ")].join(" ")).includes(q))
      .sort((a, b) => (a.region || "").localeCompare(b.region || "", "ja") || nameOf(a).localeCompare(nameOf(b), "ja"));
    $("#pickNote").textContent = `加入「${tripCfg().name}」。資料庫裡還有 ${all.length} 個地點不在這個旅程。`;
    $("#pickList").innerHTML = list.length ? list.slice(0, 150).map(p => `<div class="pick-row">
        ${cardIcon(p)}
        <div class="card-main">
          <div class="card-name">${esc(nameOf(p))}</div>
          <div class="card-sub">${esc(L_.regionLabel(p))}${p.inTrips.length ? ` · 在 ${p.inTrips.map(t => esc(names.get(t) || t)).join("、")}` : ""}</div>
        </div>
        <button class="btn" data-add="${esc(p.id)}">＋ 加入</button>
      </div>`).join("") + (list.length > 150 ? `<p class="small">還有 ${list.length - 150} 筆，請用搜尋縮小範圍。</p>` : "")
      : `<div class="empty">${all.length ? "沒有符合搜尋的地點。" : "資料庫裡的地點都已經在這個旅程了。"}</div>`;
  }
  $("#pickSheet").addEventListener("input", e => { if (e.target.matches("[data-pick-q]")) { pickQ = e.target.value.trim(); renderPickList(); } });
  $("#pickSheet").addEventListener("click", e => {
    if (e.target.closest("[data-close]")) { closeOverlay(); return; }
    const b = e.target.closest("[data-add]"); if (!b) return;
    window.Store.addToTrip(b.dataset.add);
    fitted = false;
    renderPickList();
    toast("已加入這個旅程");
  });

  /* ---------------- 排程草案 ----------------
     每個旅程的每日安排（Store.schedule()）。一項可以連到清單裡的地點，也可以只寫標題（例：下飛機）。
     提醒：App 開著時，依「目前位置 → 下一個行程地點」的直線距離粗估交通時間，算出建議出發時間；
     要在背景也收到提醒，請用「匯出到行事曆」（行事曆的鬧鐘不受 App 是否開著影響）。 */
  const LEAD_BUFFER = 10;          // 出發提醒多留的分鐘數
  const FREE_GAP = 45;             // 下一個行程出發前超過這麼多分鐘，就算「沒有排程」
  const NEAR_M = 3000;             // 建議地點的「附近」範圍（直線公尺）
  /* 子分頁（2026-12-18 使用者）：「核心行程」＝原本的排程；「建議行程」＝AI 依深度規劃排的參考版本（data.plan = "suggest"）。
     提醒、「現在」、地圖的初始範圍只看核心行程；匯出到行事曆匯出目前這個子分頁。 */
  const PLANS = [["core", "核心行程"], ["suggest", "建議行程"]];
  let schedPlan = LS.get("tripapp.schedPlan", "core") === "suggest" ? "suggest" : "core";
  const planOf = s => s.plan === "suggest" ? "suggest" : "core";
  const planSched = (plan = schedPlan) => plan === "all" ? window.Store.schedule() : window.Store.schedule().filter(s => planOf(s) === plan);
  /* 建議行程的重點標註（2027-01-02 使用者）：期待度高，或屬於核心行程的項目，名稱用粗體＋圖示。
     屬於核心行程：data.core 寫著對應的核心行程項目 id（AI 對照填的），或兩邊連到同一個地點 */
  const coreOf = s => planSched("core").find(c => c.id === s.core || (s.poi_id && c.poi_id === s.poi_id)) || null;
  function keyMarks(s) {
    if (planOf(s) !== "suggest" || s.pin) return [];
    const p = schedPlace(s);
    return [coreOf(s) && ["flag", "核心行程"], p && L_.isExpectHigh(p) && ["sparkle", "期待度高"]].filter(Boolean);
  }
  function dayLabel(s) {
    const [y, m, d] = s.split("-").map(Number);
    return `${m}/${d}（${"日一二三四五六"[new Date(y, m - 1, d).getDay()]}）`;
  }
  function schedPlace(s) { return s.poi_id ? getItem(s.poi_id) : null; }

  /* 文字裡的景點名稱 → 點了打開地點詳情（2026-12-05 使用者要求：工具、行程裡的景點連到詳細內容）。
     比對目前旅程清單的名稱：全名、去掉括號的名稱、空白分開的片段（太短、像類型的片段不算）；
     同一個寫法對到兩個以上地點就不連，避免連錯。 */
  const PLACE_GENERIC = /焼|食堂|食事|料理|レストラン|カフェ|しゃぶ|鍋|天ぷら|カレー|中華|ラーメン|うどん|そば|寿司|居酒屋|店$|並木|^～|^(?:coffee|cafe|roastery|bakery|kitchen|restaurant|factory|store|shop|hotel|museum|garden|station|setoda|okayama|kurashiki)$/i;
  const LEAD_SYMBOLS = /^[\p{Extended_Pictographic}️‍\s]+/u;   // 🎁、⚠️、✅ 這類開頭符號
  const normPlace = s => s.replace(/參/g, "参").replace(/淺/g, "浅").replace(/區/g, "区").replace(/驛/g, "駅");
  let placeRe = null, placeMap = null;
  function placeIndex() {
    if (placeRe !== null) return placeRe;
    const items = window.Store.items();
    // 地區名（例：表参道）不當成店名片段
    const areas = new Set(items.flatMap(it => String(it.region || "").split("／")).map(s => normPlace(s.trim())).filter(Boolean));
    const map = new Map();
    const add = (k, id, part) => {
      k = (k || "").trim();
      if (/^[\x00-\x7f]+$/.test(k) ? k.length < 6 : k.length < 3) return;
      if (part && (PLACE_GENERIC.test(k) || areas.has(normPlace(k)))) return;
      k = esc(k);
      map.set(k, map.has(k) && map.get(k) !== id ? null : id);
    };
    for (const it of items) {
      for (const n0 of [it.name, it.name_clean]) {
        if (!n0) continue;
        const n = n0.replace(LEAD_SYMBOLS, "");
        add(n0, it.id); add(n, it.id);
        const base = n.replace(/[（(][^）)]*[）)]/g, " ").replace(/\s+/g, " ").trim();
        add(base, it.id);
        add(base.replace(/[△◯○□◎◇☆★♪]+$/, ""), it.id);                       // もどってきたおでん△◯□ → もどってきたおでん
        add(base.replace(/^(?:瀬戸田|倉敷|岡山|尾道|宮島)(?=\S{3})/, ""), it.id, true); // 瀬戸田梅月堂 → 梅月堂
        const parts = base.split(" ");
        // 片段：從開頭算起的前幾段（例：Overview Coffee、島ごころ），以及後面的日文片段（例：御食事処 ちどり → ちどり）；
        // 中間截出來的英文（例：x Pasta）不算
        for (let j = 0; j < parts.length - 1; j++) add(parts.slice(0, j + 1).join(" "), it.id, j === 0);
        for (let i = 1; i < parts.length; i++) if (!/^[\x00-\x7f]+$/.test(parts[i])) add(parts[i], it.id, true);
      }
    }
    const keys = [...map.keys()].filter(k => map.get(k)).sort((a, b) => b.length - a.length);
    placeMap = map;
    placeRe = keys.length ? new RegExp(keys.map(k => k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|"), "g") : false;
    return placeRe;
  }
  function placeLinkHtml(id, html) { return `<a href="#" class="place-link" data-pid="${esc(id)}">${html}</a>`; }
  // html：已經 esc／linkify 過的字串；<a> 裡面的不動
  function placeLinks(html) {
    const re = placeIndex();
    if (!re || !html) return html;
    return html.split(/(<a\b[^>]*>[\s\S]*?<\/a>)/).map((seg, i) => i % 2 ? seg : seg.replace(re, m => placeLinkHtml(placeMap.get(m), m))).join("");
  }
  // 行程的目的地：清單地點 → 住宿（base: true）→ 自訂地點（dest，例：機場）→ 標題像「回飯店」的也導航回住宿
  const BACK_TO_BASE = /飯店|酒店|旅館|住宿|ホテル|hotel/i;
  function schedNavTarget(s) {
    const p = schedPlace(s); if (p) return p;
    const base = tripBase();
    if (s.base && base) return base;
    if (s.dest && s.dest.name) return s.dest;
    return base && !s.poi_id && BACK_TO_BASE.test(s.title || "") ? base : null;
  }
  // 時區：排程時間預設是日本時間；在台灣的項目（例：去程報到）存 tz: "Asia/Taipei"，跨時區的班機抵達時間用 end_tz
  const TZ_OFFSET = { "Asia/Tokyo": 9, "Asia/Taipei": 8 };
  const TZ_LABEL = { "Asia/Taipei": "台灣時間", "Asia/Tokyo": "日本時間" };
  const DEFAULT_TZ = "Asia/Tokyo";
  const schedTz = (s, key) => (key === "end" && s.end_tz) || s.tz || DEFAULT_TZ;
  function baseHtml() {
    const b = tripBase();
    if (!b) return "";
    const times = [b.checkin ? "入住 " + b.checkin : "", b.checkout ? "退房 " + b.checkout : ""].filter(Boolean).join("／");
    // 超過 30 km（例如人還在台灣）只顯示距離，不顯示估計分鐘
    const bd = state.me && Array.isArray(b.coord) ? L_.distanceM(state.me, b.coord) : null;
    const dist = bd == null ? "" : `${IC("pin")}${L_.fmtDistance(bd)}${bd < 30000 ? ` · 約 ${L_.travelMinutes(state.me, b.coord)} 分` : ""}`;
    return `<div class="panel base-card">
      <div class="base-icon">${IC("home")}</div>
      <div class="card-main"><div class="base-label">住宿據點</div>
        <div class="card-name">${esc(b.name)}</div>
        ${[esc(b.address || ""), esc(times), dist].filter(Boolean).map(x => `<div class="card-sub">${x}</div>`).join("")}
        ${b.maps_url ? `<a class="maps-link" href="${esc(b.maps_url)}" target="_blank" rel="noopener">${IC("external")}在 Google Maps 查看詳細資料</a>` : ""}</div>
      <a class="go-btn" href="${esc(L_.navUrl(b))}" target="_blank" rel="noopener" title="導航回住宿" data-go>${IC("nav")}</a>
    </div>`;
  }
  function schedName(s) {
    const p = schedPlace(s);
    if (s.title && p) return s.title + "・" + nameOf(p);
    return s.title || (p ? nameOf(p) : (s.poi_id ? "（地點已不在這個旅程）" : "（未命名）"));
  }
  function schedAt(s, key) {
    if (!s.date || !s[key]) return null;
    const [y, m, d] = s.date.split("-").map(Number), [h, mi] = s[key].split(":").map(Number);
    // 依該項目的時區換算成絕對時間，手機在台灣或日本都準
    const off = TZ_OFFSET[schedTz(s, key)] ?? 9;
    return new Date(Date.UTC(y, m - 1, d, h - off, mi));
  }
  function tripDays(plan = schedPlan) {
    const t = tripCfg(), set = new Set(planSched(plan).map(s => s.date).filter(Boolean));
    if (t.start_date && t.end_date) {
      for (let d = new Date(t.start_date + "T00:00:00"); ymd(d) <= t.end_date; d.setDate(d.getDate() + 1)) set.add(ymd(d));
    }
    return [...set].sort();
  }
  // 同一天裡：有時間的依時間排，沒有時間的依原本順序
  function daySorted(date, plan = schedPlan) {
    return planSched(plan).filter(s => s.date === date)
      .sort((a, b) => (a.order || 0) - (b.order || 0));
  }
  // 新增或改時間時，算出它在當天的位置（夾在前後兩個有時間的項目中間）
  function orderFor(date, start, excludeId) {
    const list = daySorted(date).filter(s => s.id !== excludeId);
    const max = list.reduce((m, s) => Math.max(m, s.order || 0), 0);
    if (!start) return max + 1;
    const i = list.findIndex(s => s.start && s.start > start);
    if (i < 0) return max + 1;
    const prev = i > 0 ? (list[i - 1].order || 0) : (list[i].order || 0) - 1;
    return (prev + (list[i].order || 0)) / 2;
  }

  // 目前進行中的行程（開始後到結束；沒寫結束就算 60 分鐘）
  function currentPlan(now) {
    return planSched("core").find(s => {
      const a = schedAt(s, "start"); if (!a) return false;
      const b = schedAt(s, "end") || new Date(a.getTime() + 60 * 60000);
      return a <= now && now < b;
    }) || null;
  }
  // 下一個有時間的行程，與建議出發時間
  function nextPlan(now) {
    let best = null;
    planSched("core").forEach(s => {
      const at = schedAt(s, "start");
      if (at && at > now && (!best || at < best.startAt)) best = { item: s, startAt: at };
    });
    if (!best) return null;
    const place = schedNavTarget(best.item);
    let from = state.me, fromLabel = "目前位置";
    if (!from) {
      // 還沒有定位：用同一天前一個有地點的行程當起點；都沒有就從住宿出發
      const before = daySorted(best.item.date, "core").filter(s => s.id !== best.item.id && (s.order || 0) < (best.item.order || 0));
      const prev = before.reverse().map(schedNavTarget).find(p => p && p.coord);
      const base = tripBase();
      if (prev) { from = prev.coord; fromLabel = nameOf(prev); }
      else if (base && Array.isArray(base.coord) && place !== base) { from = base.coord; fromLabel = "住宿"; }
    }
    const travel = place && place.coord && from ? L_.travelMinutes(from, place.coord) : null;
    best.place = place; best.travel = travel; best.fromLabel = fromLabel;
    best.leaveAt = new Date(best.startAt.getTime() - ((travel ?? 30) + LEAD_BUFFER) * 60000);
    return best;
  }

  /* 提醒：最上方的提示列（所有分頁都看得到）＋系統通知（App 開著、已允許通知時） */
  const remindOn = () => LS.get("tripapp.remind", false) === true;
  function renderRemind() {
    const bar = $("#remindBar");
    const now = new Date(), nx = nextPlan(now);
    if (!nx || nx.leaveAt - now > 90 * 60000) { bar.hidden = true; return; }
    const mins = Math.round((nx.leaveAt - now) / 60000);
    const urgent = mins <= 5;
    const travelTxt = nx.travel != null ? `估計交通 ${nx.travel} 分（從${nx.fromLabel}）` : "交通時間未知，先抓 30 分";
    bar.hidden = false;
    bar.classList.toggle("urgent", urgent);
    bar.innerHTML = `<b>${IC("alarm")}${esc(nx.item.start)} ${escIc(schedName(nx.item))}</b><span>${urgent ? "該出發了！" : `建議 ${hm(nx.leaveAt)} 出發（還有 ${durText(now, nx.leaveAt)}）`}・${esc(travelTxt)}</span>`;
    if (urgent && remindOn()) notifyOnce(nx);
  }
  function notifyOnce(nx) {
    const key = "tripapp.notified." + nx.item.id + "." + nx.item.date + nx.item.start;
    if (LS.get(key, false)) return;
    LS.set(key, true);
    const title = "該出發了：" + schedName(nx.item);
    const body = `${nx.item.start} 開始${nx.travel != null ? `，估計交通 ${nx.travel} 分` : ""}。點開 App 可以導航。`;
    try {
      if (!("Notification" in window) || Notification.permission !== "granted") return;
      if (navigator.serviceWorker && navigator.serviceWorker.controller) navigator.serviceWorker.ready.then(r => r.showNotification(title, { body, tag: key }));
      else new Notification(title, { body, tag: key });
    } catch (e) { console.warn(e); }
  }
  $("#remindBar").addEventListener("click", () => switchTab("schedule"));
  // App 開著時，每 30 秒更新提醒；開了提醒就每 3 分鐘悄悄更新一次位置（交通時間才準）
  const quietLocate = cb => getPosition(cb, cb);
  setInterval(() => {
    if (document.hidden) return;
    if (remindOn() && Date.now() - lastFix > 3 * 60000) quietLocate(renderRemind);
    renderRemind();
    if (state.tab === "schedule" && !overlay) renderNow();
    // 推薦分頁開著：每 3 分鐘更新一次位置，走到有目標的地點附近就會自動出現
    if (state.tab === "rec" && !overlay) { if (Date.now() - lastFix > 3 * 60000) recLocate(); else renderRec(); }
  }, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) render(); });

  function nowHtml() {
    const now = new Date(), cur = currentPlan(now), nx = nextPlan(now);
    const free = !cur && (!nx || nx.leaveAt - now > FREE_GAP * 60000);
    let html = "";
    if (cur) html += `<p>${IC("pin")}<b>現在：${escIc(schedName(cur))}</b>${cur.end ? `（到 ${esc(cur.end)}）` : ""}</p>`;
    if (nx) {
      const p = nx.place;
      html += `<p>${IC("next")}下一個：<b>${esc(nx.item.start)} ${escIc(schedName(nx.item))}</b>　建議 <b>${whenHm(nx.leaveAt)}</b> 出發
        <span class="small">（${nx.travel != null ? `估計交通 ${nx.travel} 分，從${esc(nx.fromLabel)}` : "交通時間未知，先抓 30 分"}）</span>
        ${p ? `<a class="link-btn" href="${esc(L_.navUrl(p))}" target="_blank" rel="noopener">${IC("nav")}導航</a>` : ""}</p>`;
    }
    // 不是今天的就只寫出發日期時間，避免和上方「距離出發還有…」（以日期算）差一天（2026-12-03 測試 C13）
    if (free) html += `<p class="free-q">${nx ? (L_.sameDay(nx.leaveAt, now) ? `離下個行程出發還有 ${durText(now, nx.leaveAt)}。` : "目前沒有進行中的行程。") : "現在沒有排程。"}
      <button class="link-btn" data-torec>${IC("sparkle")}看附近推薦</button></p>`;
    return html || `<p class="small">還沒有排程。</p>`;
  }
  function renderNow() { const el = $("#nowCard"); if (el) el.innerHTML = nowHtml(); }

  /* 目標清單：這個旅程所有地點的目標，依目標名稱分組；可勾選完成（存在旅程清單的 goals[].done，不影響分數） */
  const goalLabel = g => esc(g.name);
  function goalGroups() {
    const groups = new Map();
    // 社群熱推不列在這裡（2026-12-03 使用者決定放到推薦分頁）
    tripItems().filter(it => !it.archived).forEach(it => L_.goalList(it).filter(g => !L_.isHotGoal(g)).forEach(g => {
      if (!groups.has(g.name)) groups.set(g.name, []);
      groups.get(g.name).push({ it, g });
    }));
    return [...groups.entries()].map(([name, rows]) => {
      rows.sort((a, b) => (!!a.g.done - !!b.g.done) || ((distOf(a.it) ?? 1e9) - (distOf(b.it) ?? 1e9)));
      const done = rows.filter(r => r.g.done).length;
      // 大類：有一處寫了 kind 就用它，不然看第一個地點（2026-12-21）
      const set = rows.find(r => L_.GOAL_KINDS.some(k => k[0] === r.g.kind));
      const kind = L_.goalKind(set ? set.g : null, (set || rows[0]).it);
      return { name, rows, done, kind };
    }).sort((a, b) => ((a.done === a.rows.length) - (b.done === b.rows.length)) || a.name.localeCompare(b.name, "zh-Hant"));
  }
  const goalGrpOpen = new Set();   // 展開中的目標（重畫後保持）
  const goalKindShut = new Set();  // 收起來的大類（預設全部展開）
  function goalsHtml() {
    const groups = goalGroups();
    if (!groups.length) return "";
    const allDone = groups.filter(g => g.done === g.rows.length).length;
    return `<details class="panel goal-panel" ${state.goalsOpen ? "open" : ""} data-goals>
      <summary><b>${IC("target")}目標清單</b><span class="small">${groups.length} 個目標・已完成 ${allDone}</span></summary>
      ${tipsHtml([
        "分成要吃的、要買的、要去的，點目標展開地點。",
        "打勾＝完成，不影響分數。",
        "只要在一個地方完成的目標（例如買圍巾），按「整組完成」。",
        "分類不對：到地點詳情，點目標標籤前面的小字切換。",
        "「社群熱推」不列在這裡：清單排序選「社群熱推多→少」，或到推薦分頁看附近的。"])}
      <div class="tree-tools"><button class="link-btn" data-gx="open">全部展開</button><button class="link-btn" data-gx="close">全部收合</button></div>
      ${L_.GOAL_KINDS.map(([kid, klabel]) => {
        const kg = groups.filter(g => g.kind === kid);
        if (!kg.length) return "";
        const kDone = kg.filter(g => g.done === g.rows.length).length;
        return `<details class="goal-kind" data-gkind="${kid}" ${goalKindShut.has(kid) ? "" : "open"}>
        <summary class="goal-kind-head"><b>${klabel}</b><span class="small">${kg.length} 個・已完成 ${kDone}</span></summary>
      ${kg.map(gr => {
        const allOk = gr.done === gr.rows.length;
        const next = gr.rows.find(r => !r.g.done) || gr.rows[0];   // 已依「未完成→距離」排序，第一筆就是最近的未完成地點
        const nd = distOf(next.it);
        const hint = gr.rows.length > 1 ? `最近：${nameOf(next.it)}${nd != null ? ` ${L_.fmtDistance(nd)}` : ""}` : nameOf(next.it);
        return `<details class="goal-grp ${allOk ? "all-done" : ""}" data-ggrp="${esc(gr.name)}" ${goalGrpOpen.has(gr.name) ? "open" : ""}>
        <summary class="goal-head">
          <span class="goal-name">${allOk ? IC("check") : ""}${esc(gr.name)}
            <span class="goal-hint">${esc(hint)}</span></span>
          <span class="small">${gr.rows.length > 1 ? `${gr.done}/${gr.rows.length} 處` : allOk ? "已完成" : "1 處"}</span>
          ${gr.rows.length > 1 ? `<button class="link-btn" data-gall="${esc(gr.name)}">${allOk ? "取消完成" : "整組完成"}</button>` : ""}
        </summary>
        ${gr.rows.map(({ it, g }) => `<div class="goal-item ${g.done ? "done" : ""}" data-id="${esc(it.id)}">
          <button class="goal-check" data-gdone="${esc(g.name)}" aria-label="${g.done ? "取消完成" : "標記完成"}">${g.done ? IC("box-check") : IC("box")}</button>
          <div class="card-main"><div class="card-name">${it.must_go ? `<span class="star">${IC("star", "fill")}</span>` : ""}${esc(nameOf(it))}</div>
            <div class="card-sub">${esc(L_.regionLabel(it))}${distOf(it) != null ? ` · ${IC("pin")}${L_.fmtDistance(distOf(it))}` : ""}</div></div>
          ${Array.isArray(it.coord) || it.address ? `<a class="go-btn" href="${esc(L_.navUrl(it))}" target="_blank" rel="noopener" title="導航" data-go>${IC("nav")}</a>` : ""}
        </div>`).join("")}
      </details>`;
      }).join("")}
      </details>`;
      }).join("")}
    </details>`;
  }
  // 目標清單的點擊（2026-11-29 起在工具分頁）；有處理就回傳 true
  function goalClick(e) {
    if (e.target.closest("[data-goals] > summary")) { state.goalsOpen = !e.target.closest("[data-goals]").open; return true; }
    // 全部展開／全部收合：大類和每個目標一起（2026-12-23）
    const gx = e.target.closest("[data-gx]");
    if (gx) {
      const open = gx.dataset.gx === "open";
      gx.closest("[data-goals]").querySelectorAll("details.goal-kind, details.goal-grp").forEach(d => {
        d.open = open;
        if (d.dataset.gkind) { if (open) goalKindShut.delete(d.dataset.gkind); else goalKindShut.add(d.dataset.gkind); }
        else if (open) goalGrpOpen.add(d.dataset.ggrp); else goalGrpOpen.delete(d.dataset.ggrp);
      });
      return true;
    }
    const ks = e.target.closest(".goal-kind > summary");
    if (ks) {
      const k = ks.parentElement.dataset.gkind;
      if (ks.parentElement.open) goalKindShut.add(k); else goalKindShut.delete(k);
      return true;
    }
    const gs = !e.target.closest("[data-gall]") && e.target.closest(".goal-grp > summary");
    if (gs) {
      const name = gs.parentElement.dataset.ggrp;
      if (gs.parentElement.open) goalGrpOpen.delete(name); else goalGrpOpen.add(name);
      return true;
    }
    const gd = e.target.closest("[data-gdone]");
    if (gd) {
      const row = gd.closest("[data-id]"), it = getItem(row.dataset.id);
      const g = it && L_.goalList(it).find(x => x.name === gd.dataset.gdone);
      if (g) { setGoalDone(it.id, g.name, !g.done); toast(g.done ? "已取消完成" : "完成：" + g.name); }
      return true;
    }
    const ga = e.target.closest("[data-gall]");
    if (ga) {
      e.preventDefault();   // 按鈕在 summary 裡，不要順便展開／收合
      const gr = goalGroups().find(x => x.name === ga.dataset.gall); if (!gr) return true;
      const done = gr.done !== gr.rows.length;
      if (done && !confirm(`把「${gr.name}」的 ${gr.rows.length} 處都標成完成？`)) return true;
      gr.rows.forEach(r => setGoalDone(r.it.id, gr.name, done));
      toast(done ? "整組完成：" + gr.name : "已取消完成：" + gr.name);
      return true;
    }
    const gi = e.target.closest(".goal-item"); if (gi) { openDetail(gi.dataset.id); return true; }
    return false;
  }
  function setGoalDone(id, name, done) {
    const it = getItem(id); if (!it) return;
    const goals = L_.goalList(it).map(g => {
      if (g.name !== name) return g;
      const o = Object.assign({}, g); if (done) o.done = true; else delete o.done; return o;
    });
    window.Store.patch(id, { goals });
  }

  /* ---------------- 推薦（獨立分頁） ----------------
     有還沒完成目標的地點：人在附近（直線 3 km 內）就自動列出、放最上面。
     其他地點：選「想做什麼」才列出。都只找這個旅程清單裡、沒封存、今天有開的地點。 */
  let recLocErr = false;
  function recLocate() {
    getPosition(() => { recLocErr = false; renderRec(); }, () => { recLocErr = true; renderRec(); });
  }
  /* 推薦的中心點（2026-12-05 UI 評估 #6）：預設是目前位置；拿不到位置或想先看別的地方時，
     可以改成住宿或清單裡的某個車站（用那個車站附近地點的平均位置） */
  let recCenter = "me";
  let recEnv = "";   // 推薦的「只看室內／戶外」
  function recCenters() {
    const out = [];
    const base = tripBase();
    if (base && Array.isArray(base.coord)) out.push({ key: "base", label: "住宿：" + base.name, coord: base.coord });
    const st = new Map();
    tripItems().filter(it => !it.archived && Array.isArray(it.coord)).forEach(it => {
      const k = L_.regionKeys(it).station;
      if (!st.has(k)) st.set(k, { key: "st:" + k, label: L_.regionLabel(it), pts: [] });
      st.get(k).pts.push(it.coord);
    });
    [...st.values()].sort((a, b) => b.pts.length - a.pts.length).forEach(s => out.push({
      key: s.key, label: `${s.label}（${s.pts.length}）`,
      coord: [s.pts.reduce((a, p) => a + p[0], 0) / s.pts.length, s.pts.reduce((a, p) => a + p[1], 0) / s.pts.length]
    }));
    return out;
  }
  function recOrigin() {
    if (recCenter === "me") return state.me;
    const c = recCenters().find(x => x.key === recCenter);
    return c ? c.coord : null;
  }
  const hasGoal = it => L_.openGoals(it).length > 0;
  function nearbyOf(test) {
    const o = recOrigin();
    if (!o) return [];
    // 公休依上方「查看日期」判斷，和清單一致（2026-12-05 UI 評估 #2）
    return tripItems().filter(it => !it.archived && Array.isArray(it.coord) && test(it))
      .filter(it => { const c = L_.closedOn(it, state.date).level; return c !== "closed" && c !== "gone"; })
      .map(it => ({ it, d: L_.distanceM(o, it.coord) }))
      .sort((a, b) => a.d - b.d);
  }
  // 期待度高的排前面（2026-12-08 使用者決定）；同一級裡維持原本的順序（Array.sort 是穩定排序）
  const expectFirst = list => list.sort((a, b) => (L_.isExpectHigh(b.it) ? 1 : 0) - (L_.isExpectHigh(a.it) ? 1 : 0));
  const nearGoals = () => expectFirst(nearbyOf(hasGoal).filter(x => x.d <= NEAR_M));
  function suggestions(kind) {
    const opt = L_.SUGGEST.find(o => o.id === kind);
    if (!opt) return [];
    // 已經列在「附近的目標」的不重複
    const shown = new Set(nearGoals().map(x => x.it.id));
    // 室內／戶外疊在行動上（2026-12-07）
    const envOk = it => !recEnv || L_.envIds(it).includes(recEnv);
    let list = nearbyOf(it => opt.test(it) && envOk(it)).filter(x => !shown.has(x.it.id));
    // 社群熱推：附近的先按被提到的次數排（多的在前），同次數再比距離
    if (kind === "hot") list = list.filter(x => x.d <= NEAR_M).sort((a, b) => L_.mentionCount(b.it) - L_.mentionCount(a.it) || a.d - b.d)
      .concat(list.filter(x => x.d > NEAR_M));
    // 「附近」＝直線 3 km 內；3 km 內都沒有時，列最近的 3 個並標「較遠」
    // 期待度高的先列（3 km 內最多 6 個，所以高的不會被擠掉）
    const near = expectFirst(list.filter(x => x.d <= NEAR_M));
    return near.length ? near.slice(0, 6) : expectFirst(list.slice(0, 3)).map(x => Object.assign(x, { far: true }));
  }
  function sgRowHtml({ it, d }) {
    const goals = L_.openGoals(it);
    const hot = L_.mentionCount(it), food = it.is_food ? L_.comboScore(it) : null;
    // 現在有沒有開：只在看「今天」時顯示（依營業時間粗估，寫法不確定的不顯示）（2026-12-05 UI 評估 #9）
    const os = L_.sameDay(state.date, today()) ? L_.openStatus(it, new Date()) : null;
    const osBadge = os ? `<span class="badge ${os.level === "open" ? "b-open" : "b-maybe"}">${esc(os.text)}</span>` : "";
    const nw = s => `<span class="nowrap">${s}</span>`;
    return `<div class="sg-row" data-id="${esc(it.id)}">
      ${cardIcon(it)}
      <div class="card-main"><div class="card-name">${esc(nameOf(it))}</div>
        <div class="card-sub">${L_.isExpectHigh(it) ? `<span class="badge b-expect">${IC("sparkle")}期待高</span>` : ""}${osBadge}${cautionBadges(it, 2)}<span class="rg">${[esc(L_.subOf(it) || ""), nw(`${IC("pin")}${L_.fmtDistance(d)}`), nw(`約 ${L_.travelMinutes(recOrigin(), it.coord)} 分`), food != null ? nw(`餐飲 ${Math.round(food * 10) / 10}`) : "", hot >= 2 ? nw(`${IC("hot")}${hot} 次提到`) : ""].filter(Boolean).join(" · ")}</span></div>
        ${goals.length ? `<div class="card-goals">${IC("target")}${goals.map(goalLabel).join("、")}</div>` : ""}</div>
      <a class="go-btn" href="${esc(L_.navUrl(it))}" target="_blank" rel="noopener" title="導航" aria-label="導航到 ${esc(nameOf(it))}" data-go>${IC("nav")}</a>
    </div>`;
  }
  function recHtml() {
    const now = new Date(), cur = currentPlan(now), nx = nextPlan(now);
    let head = "";
    if (cur) head += `<p>${IC("pin")}現在：<b>${escIc(schedName(cur))}</b>${cur.end ? `（到 ${esc(cur.end)}）` : ""}</p>`;
    if (nx && nx.leaveAt - now < 12 * 3600000) head += `<p>${IC("next")}下一個：<b>${esc(nx.item.start)} ${escIc(schedName(nx.item))}</b>，建議 <b>${whenHm(nx.leaveAt)}</b> 出發（還有 ${durText(now, nx.leaveAt)}）</p>`;
    const centers = recCenters();
    if (recCenter !== "me" && !centers.some(c => c.key === recCenter)) recCenter = "me";
    const loc = recCenter !== "me" ? "" : state.me ? `${IC("pin")}依目前位置（${hm(new Date(lastFix))} 更新）`
      : recLocErr ? IC("warning") + "拿不到位置（請在瀏覽器允許定位），可以改從下面選一個地方當中心" : "取得位置中…";
    head += `<div class="rec-center"><label for="recCenterSel">以哪裡為中心</label>
      <select id="recCenterSel" data-center>
        <option value="me" ${recCenter === "me" ? "selected" : ""}>我目前的位置</option>
        ${centers.map(c => `<option value="${esc(c.key)}" ${recCenter === c.key ? "selected" : ""}>${esc(c.label)}</option>`).join("")}
      </select></div>`;
    if (loc) head += `<p class="small">${loc} <button class="link-btn" data-relocate>更新位置</button></p>`;
    if (!L_.sameDay(state.date, today())) head += `<p class="small">${IC("calendar")}依上方選的 <b>${L_.dateLabel(state.date)}</b> 排除公休（要看今天，點上方日期改回今天）。</p>`;
    if (!recOrigin()) return head + (recLocErr ? emptyHtml("開啟位置資訊，或在上面選一個車站當中心，再找附近的地點。") : "");

    const goals = nearGoals();
    let html = head + `<div class="panel"><h3>${IC("target")}附近的目標</h3>
      ${goals.length ? `<div class="suggest-list">${goals.map(sgRowHtml).join("")}</div>`
        : `<p class="small">3 km 內沒有還沒完成目標的地點。</p>`}</div>`;
    html += `<div class="panel"><h3>想做什麼？</h3>
      <div class="chips suggest-chips">${L_.SUGGEST.map(o => `<button class="chip ${state.suggest === o.id ? "on" : ""}" data-suggest="${o.id}">${IC(SUGGEST_KEY[o.id] || "pin")}${o.label}</button>`).join("")}</div>
      <div class="chips suggest-env"><span class="d-sub">只看</span>${L_.ENV.map(e => `<button class="chip ${recEnv === e.id ? "on" : ""}" data-recenv="${e.id}">${IC(e.id === "in" ? "store" : "park")}${e.label}</button>`).join("")}</div>`;
    if (state.suggest) {
      const list = suggestions(state.suggest);
      // 上面「附近的目標」已經有符合的就不重複列；這時候要說「除了上面的」，不然看起來像附近沒有（2026-12-07 第二次人格測試 C3）
      const opt = L_.SUGGEST.find(o => o.id === state.suggest);
      const inGoals = nearGoals().filter(x => opt && opt.test(x.it) && (!recEnv || L_.envIds(x.it).includes(recEnv))).length;
      const but = inGoals ? `除了上面「附近的目標」裡的 ${inGoals} 個，` : "";
      html += list.length ? (list[0].far ? `<p class="small">${but}3 km 內沒有${but ? "其他" : ""}符合的地點，以下是最近的：</p>` : "") + `<div class="suggest-list">${list.map(sgRowHtml).join("")}</div>`
        : `<p class="small">${but || ""}附近沒有其他符合的地點（或都公休）。</p>`;
    }
    html += `</div>` + tipsHtml([
      "期待度高的排前面，其他依直線距離排序（社群熱推先比被提到的次數）。",
      `已排除${dayWord()}公休、已封存的地點。`,
      "「營業中／幾點開」依營業時間粗估。",
      "交通時間是粗估，以 Google Maps 為準。"]);
    return html;
  }
  function renderRec() { $("#recView").innerHTML = recHtml(); }
  $("#recView").addEventListener("change", e => {
    if (!e.target.matches("[data-center]")) return;
    recCenter = e.target.value;
    if (recCenter === "me" && !state.me) recLocate();
    renderRec();
  });
  $("#recView").addEventListener("click", e => {
    if (e.target.closest("[data-go]")) return;
    if (e.target.closest("[data-relocate]")) { toast("取得位置中…"); recLocate(); return; }
    const re = e.target.closest("[data-recenv]");
    if (re) { recEnv = recEnv === re.dataset.recenv ? "" : re.dataset.recenv; renderRec(); return; }
    const sg = e.target.closest("[data-suggest]");
    if (sg) { state.suggest = state.suggest === sg.dataset.suggest ? null : sg.dataset.suggest; renderRec(); return; }
    const row = e.target.closest(".sg-row"); if (row) openDetail(row.dataset.id);
  });

  // 行程的「推薦工具」：連到工具清單裡的一筆，點了跳到工具分頁並展開那一筆
  function schedToolHtml(s) {
    const t = s.tool_id && window.Store.tools().find(x => x.id === s.tool_id);
    return t ? `<button type="button" class="sched-link sched-tool" data-tool="${esc(t.id)}">${IC("toolbox")}推薦工具：${esc(t.title || "（未命名）")}</button>` : "";
  }
  function openTool(id) {
    state.toolOpen = Object.assign({}, state.toolOpen, { [id]: true });
    switchTab("tools");
    // 等重畫完再捲到那一筆
    setTimeout(() => {
      const card = [...document.querySelectorAll("#toolsView [data-tid]")].find(el => el.dataset.tid === id);
      if (card) card.scrollIntoView({ block: "start", behavior: "smooth" });
    }, 80);
  }

  /* 行程分頁最上方的插圖＋出發倒數 */
  // 星星：只在深色時顯示（CSS 的 --e-night）
  const HERO_STARS = `<g class="e-stars" fill="#F6D27A" stroke="none">${[[22, 18], [104, 26], [150, 14], [182, 44], [246, 20], [338, 66], [128, 58]]
    .map(([x, y], i) => `<circle cx="${x}" cy="${y}" r="${i % 3 ? 1.8 : 2.6}"/>`).join("")}</g>`;
  const HERO_ART = {
    /* 瀬戸內春天：倉敷白壁、渡輪、島上鳥居、油菜花、梅枝（2026-12-07 改用 ChatGPT 畫的插圖，裁成 360:140 壓縮成 JPG）。
       白天、夜晚各一張，CSS 依明暗只顯示一張（兩張都 lazy，display:none 的那張不會下載） */
    setouchi: `<img class="hero-art hero-img hero-day" src="img/hero_setouchi_spring.jpg" width="1080" height="420" alt="" loading="lazy" decoding="async">
      <img class="hero-art hero-img hero-night" src="img/hero_setouchi_spring_night.jpg" width="1080" height="420" alt="" loading="lazy" decoding="async">`,
    // 其他目的地：山、太陽、小火車
    default: `<svg class="hero-art" viewBox="0 0 360 140" aria-hidden="true"><g stroke="#3E3A39" stroke-width="3" stroke-linejoin="round" stroke-linecap="round">
      ${HERO_STARS}<circle class="a-sun" cx="300" cy="38" r="17" fill="#F6D27A"/>
      <path class="a-cloud" d="M40 40a11 11 0 0 1 20-6a9 9 0 0 1 16 5a8 8 0 0 1-2 16H44a8 8 0 0 1-4-15z" fill="#fff"/>
      <path d="M-10 112L70 46L150 112Z" fill="#B9DAA5"/>
      <path d="M100 112L182 34L264 112Z" fill="#A8D3E6"/>
      <path d="M162 53l20-19l20 19l-10 6l-10-7l-10 7z" fill="#fff"/>
      <path d="M0 118H360" fill="none"/>
      <g class="a-boat">
        <rect x="196" y="88" width="104" height="24" rx="8" fill="#F2A497"/>
        <rect x="206" y="94" width="16" height="10" rx="2" fill="#fff"/><rect x="230" y="94" width="16" height="10" rx="2" fill="#fff"/><rect x="254" y="94" width="16" height="10" rx="2" fill="#fff"/>
        <circle cx="216" cy="116" r="5" fill="#F6D27A"/><circle cx="280" cy="116" r="5" fill="#F6D27A"/>
      </g></g></svg>`
  };
  // 旅程的場景：瀬戸内（春，櫻粉）、東京（秋，銀杏黃）、其他（通用）。背景花紋、季節色、頂部插圖都看這個
  function tripScene(t) {
    const s = (t.dest || "") + (t.name || "") + (t.id || "");
    if (/岡山|広島|廣島|尾道|宮島|倉敷|瀬戸内|瀨戶內|四国|四國/.test(s)) return "setouchi";
    if (/東京|tokyo/i.test(s)) return "tokyo";
    return "default";
  }
  function heroScene(t) { return tripScene(t) === "setouchi" ? "setouchi" : "default"; }
  function countdownHtml(t) {
    if (!t.start_date) return "";
    const day = s => new Date(s + "T00:00:00");
    const now = day(ymd(new Date())), start = day(t.start_date), end = t.end_date ? day(t.end_date) : start;
    const diff = Math.round((start - now) / 86400000), total = Math.round((end - start) / 86400000) + 1;
    if (diff > 0) {
      // 最大單位到「月」：3 個月 7 天；不到一個月就只寫天
      const { months, rest } = monthsBetween(now, start), days = Math.round(rest / 86400000);
      return "距離出發還有" + (months ? `<b>${months}</b>個月` : "") + (days || !months ? `<b>${days}</b>天` : "");
    }
    if (diff === 0) return "今天出發！";
    if (now <= end) return `旅程第<b>${Math.round((now - start) / 86400000) + 1}</b>天（共 ${total} 天）`;
    return "旅程已結束";
  }
  function heroHtml() {
    const t = tripCfg(), cd = countdownHtml(t);
    const dates = t.start_date ? dayLabel(t.start_date) + (t.end_date && t.end_date !== t.start_date ? " – " + dayLabel(t.end_date) : "") : "";
    // 旅行期間插圖收起來，行程往上移（2026-12-05 UI 評估 #15）
    const today0 = ymd(new Date()), during = t.start_date && today0 >= t.start_date && today0 <= (t.end_date || t.start_date);
    return `<div class="hero${during ? " compact" : ""}">${during ? "" : HERO_ART[heroScene(t)]}
      <div class="hero-text"><h2>${esc(t.name || "")}</h2>${dates ? `<div class="hero-dates">${esc(dates)}</div>` : ""}${cd ? `<div class="hero-count">${cd}</div>` : ""}</div></div>`;
  }

  // 行程分頁的日期切換：null＝全部日期
  let schedDay = null, schedPop = false;
  function renderSchedule() {
    placeRe = null;
    const allDays = tripDays();
    if (schedDay && !allDays.includes(schedDay)) schedDay = null;
    const days = schedDay ? [schedDay] : allDays;
    const today = ymd(new Date());
    const pop = schedPop; schedPop = false;
    const dayTabs = allDays.length > 1 ? `<div class="day-tabs${pop ? " pop" : ""}" role="tablist" aria-label="切換日期">
        <button class="chip ${schedDay ? "" : "on"}" data-day="" role="tab" aria-selected="${!schedDay}">全部</button>
        ${allDays.map(d => `<button class="chip ${d === schedDay ? "on" : ""}" data-day="${d}" role="tab" aria-selected="${d === schedDay}">${esc(dayLabel(d))}${d === today ? " ・今天" : ""}</button>`).join("")}
      </div>` : "";
    const core = schedPlan === "core";
    const folderTabs = `<div class="folder-tabs" role="tablist" aria-label="行程版本">
        ${PLANS.map(([k, label]) => `<button class="ftab ${k === schedPlan ? "on" : ""}" data-plan="${k}" role="tab" aria-selected="${k === schedPlan}">${label}</button>`).join("")}
      </div>`;
    $("#scheduleView").innerHTML = `${folderTabs}${heroHtml()}${baseHtml()}
      ${core ? `<div class="panel now-card"><h3>現在</h3><div id="nowCard">${nowHtml()}</div></div>` : ""}
      <div class="sched-tools">
        <button class="btn" data-s="add">＋ 新增行程</button>
        <button class="btn" data-s="ics">${IC("calendar")}匯出到行事曆</button>
        ${core ? `<button class="btn ${remindOn() ? "must-on" : ""}" data-s="remind">${remindOn() ? IC("bell") + "提醒：開" : IC("bell-off") + "提醒：關"}</button>` : ""}
      </div>
      ${tipsHtml(core ? ["排程草案，可以隨時改。", "提醒只在 App 開著時有效；要在背景也收到提醒，請「匯出到行事曆」。"]
        : ["AI 排的參考版本，可以拿來和核心行程比較。", `粗體＋圖示是重點：${IC("flag")}＝核心行程裡的項目，${IC("sparkle")}＝期待度高。`, "提醒和「現在」只看核心行程。", "車次時間是參考值，出發前要再查。"])}
      ${dayTabs}
      ${days.length ? days.map(date => `
        <div class="day ${core ? "" : "plan-suggest "}${date === today ? "today" : ""}${pop ? " pop" : ""}">
          <div class="day-head">${dayLabel(date)}${date === today ? '<span class="badge b-must">今天</span>' : ""}</div>
          ${daySorted(date).filter(s => s.pin).map(s => `<div class="sched-row sched-pin" data-sid="${esc(s.id)}" tabindex="0" role="button">
              <div class="sched-time">${IC("pin-top")}</div>
              <div class="card-main"><div class="card-name">${escIc(s.title || s.url || "（置頂）")}</div>
                ${schedSumHtml(s)}</div>
              ${s.url ? `<a class="go-btn" href="${esc(s.url)}" target="_blank" rel="noopener" title="打開連結" data-go>${IC("external")}</a>` : ""}
            </div>`).join("")}
          ${daySorted(date).filter(s => !s.pin).map(s => {
            const p = schedPlace(s), go = schedNavTarget(s), marks = keyMarks(s);
            const whereHtml = p ? esc(L_.regionLabel(p)) : go ? IC(go === tripBase() ? "home" : "pin") + esc(go.name) : "";
            const tzNote = s.tz && s.tz !== DEFAULT_TZ ? TZ_LABEL[s.tz] || s.tz : "";
            // 排版（2026-12-07）：名稱 → 標記＋地區 → 備註自成一段（不再和地區擠在同一行用「·」接起來）
            const meta = [whereHtml, esc(tzNote)].filter(Boolean).join(" · ");
            // 連到清單地點時，那天公休就提醒（2026-12-03 測試 C4）
            const cl = p ? L_.closedOn(p, new Date(date + "T00:00:00")) : null;
            const clBadge = cl && ["closed", "maybe", "gone"].includes(cl.level)
              ? `<span class="badge ${cl.level === "maybe" ? "b-maybe" : "b-closed"}">${IC("closed")}${cl.level === "gone" ? esc(cl.text) : "這天" + esc(cl.text)}</span>` : "";
            const mustTag = p && p.must_go ? `<span class="badge b-must">${IC("star")}必去</span>` : "";
            const sub = mustTag + clBadge + (p ? cautionBadges(p, 2) : "") + (meta ? `<span class="rg">${meta}</span>` : "");
            return `<div class="sched-row${marks.length ? " key" : ""}" data-sid="${esc(s.id)}" tabindex="0" role="button">
              <div class="sched-time">${s.start ? esc(s.start) + (s.end ? `<small>–${esc(s.end)}</small>` : "") : "<small>時間未定</small>"}</div>
              <div class="card-main"><div class="card-name">${marks.map(([k, t]) => `<span class="key-ic k-${k}" role="img" aria-label="${t}" title="${t}">${IC(k)}</span>`).join("")}${escIc(schedName(s))}</div>
                ${sub ? `<div class="card-sub">${sub}</div>` : ""}
                ${schedSumHtml(s)}</div>
              ${go ? `<a class="go-btn" href="${esc(L_.navUrl(go))}" target="_blank" rel="noopener" title="導航" data-go>${IC("nav")}</a>` : ""}
            </div>`;
          }).join("") || (daySorted(date).some(s => s.pin) ? "" : '<div class="small sched-empty">（這天還沒有安排）</div>')}
        </div>`).join("") : emptyHtml(core ? "還沒有排程。按「＋ 新增行程」開始，或到「推薦」分頁找附近的地點。" : "這個旅程還沒有建議行程。")}`;
    // 選了某一天：把那天的日期鈕捲到看得到的地方（2026-12-05 UI 評估 #15）
    const onTab = schedDay && $("#scheduleView .day-tabs .chip.on");
    if (onTab) { const bar = onTab.parentElement; bar.scrollLeft = onTab.offsetLeft - (bar.clientWidth - onTab.offsetWidth) / 2; }
  }
  // 鍵盤：行程列可以 Tab 到，按 Enter／空白鍵打開詳情（列上的鉛筆拿掉後，鍵盤要有別的路）
  $("#scheduleView").addEventListener("keydown", e => {
    if ((e.key === "Enter" || e.key === " ") && e.target.matches(".sched-row[data-sid]")) { e.preventDefault(); openSchedView(e.target.dataset.sid); }
  });
  $("#scheduleView").addEventListener("click", async e => {
    if (e.target.closest("[data-go]")) return;
    const ft = e.target.closest("[data-plan]");
    if (ft) {
      if (ft.dataset.plan !== schedPlan) { schedPlan = ft.dataset.plan; LS.set("tripapp.schedPlan", schedPlan); renderSchedule(); $("#scheduleView").scrollTop = 0; }
      return;
    }
    const dt = e.target.closest("[data-day]");
    if (dt) {
      const next = dt.dataset.day || null;
      // 選了某一天，上方「查看日期」也跟著換到那天（清單的公休就看那天）；選「全部」不動
      if (next) { state.date = new Date(next + "T00:00:00"); renderTop(); }
      if (next !== schedDay) { schedDay = next; schedPop = true; renderSchedule(); }
      return;
    }
    if (e.target.closest("[data-torec]")) { switchTab("rec"); return; }
    const pl = e.target.closest("[data-pid]"); if (pl) { e.preventDefault(); openDetail(pl.dataset.pid); return; }
    const tl = e.target.closest("[data-tool]"); if (tl) { openTool(tl.dataset.tool); return; }
    // 2026-12-07 使用者：列表只看總覽，點進去先看詳情，要改再按「編輯」
    const row = e.target.closest("[data-sid]"); if (row) { openSchedView(row.dataset.sid); return; }
    const b = e.target.closest("[data-s]"); if (!b) return;
    if (b.dataset.s === "add") openSchedEdit(null);
    if (b.dataset.s === "ics") exportIcs();
    if (b.dataset.s === "remind") {
      if (remindOn()) { LS.set("tripapp.remind", false); toast("已關閉提醒"); }
      else {
        let perm = "unsupported";
        try { if ("Notification" in window) perm = await Notification.requestPermission(); } catch (err) { }
        LS.set("tripapp.remind", true);
        quietLocate(renderRemind);
        toast(perm === "granted" ? "已開啟提醒（App 開著時會跳通知）" : "已開啟提醒；這支手機的瀏覽器不允許通知，只會在 App 上方顯示");
      }
      renderSchedule();
    }
  });

  /* 行程備註的排法（2026-12-07 使用者：總覽簡述、點進去看詳情，排版照文字密度整合的原則）：
     - 一行一點：在「。」「；」「｜」後面換行，括號裡面不斷（和注意事項同一套規則），文字不改
     - 「已確認：」「備案：」這種開頭短詞加粗，時段加粗，括號（多半是來源）調淡 */
  function noteLines(note) {
    const out = [];
    String(note || "").split(/\r?\n/).forEach(para => {
      let cur = "", depth = 0;
      for (const ch of para) {
        cur += ch;
        if ("（(「『".includes(ch)) depth++;
        else if ("）)」』".includes(ch)) depth = Math.max(0, depth - 1);
        else if (depth === 0 && "。；｜".includes(ch)) { out.push(cur); cur = ""; }
      }
      out.push(cur);
    });
    // 換行處的「；」「｜」已經用換行表示，拿掉；「。」留著
    return out.map(s => s.replace(/^｜/, "").replace(/[；｜]\s*$/, "").trim()).filter(s => s && !/^[。；｜]$/.test(s));
  }
  // 列表用的一行簡述：備註第一點，去掉括號裡的來源，太長的由 CSS 截成一行
  function schedSumHtml(s) {
    const first = noteLines(s.note)[0];
    if (!first) return "";
    const t = first.replace(/（[^（）]*）|\([^()]*\)/g, "").replace(/[。；｜\s]+$/, "").trim();
    return t ? `<div class="sched-sum">${escIc(t)}</div>` : "";
  }
  /* 行程詳情（只看）：按「編輯」才進表單 */
  let schedViewId = null;
  function openSchedView(id) {
    if (!window.Store.schedule().some(x => x.id === id)) return;
    showOverlay("sched");
    schedViewId = id; editingSid = id;
    renderSchedView();
    $("#schedSheet").scrollTop = 0;
  }
  function renderSchedView() {
    const s = window.Store.schedule().find(x => x.id === schedViewId);
    const sh = $("#schedSheet");
    if (!s) { schedViewId = null; closeOverlay(); return; }
    const p = schedPlace(s), go = schedNavTarget(s);
    const time = s.pin ? `${IC("pin-top")}置頂` : s.start ? `${IC("clock")}${esc(s.start)}${s.end ? "–" + esc(s.end) : ""}` : `${IC("clock")}時間未定`;
    const tz = s.tz && s.tz !== DEFAULT_TZ ? TZ_LABEL[s.tz] || s.tz : "";
    const cl = p && s.date ? L_.closedOn(p, new Date(s.date + "T00:00:00")) : null;
    const dayBadge = !cl ? "" : ["closed", "maybe", "gone"].includes(cl.level)
      ? `<span class="badge ${cl.level === "maybe" ? "b-maybe" : "b-closed"}">${IC(cl.level === "maybe" ? "question" : "closed")}${cl.level === "gone" ? esc(cl.text) : "這天" + esc(cl.text)}</span>`
      : cl.level === "open" ? `<span class="badge b-open">${IC("check")}這天有開</span>` : "";
    const lines = noteLines(s.note);
    const where = p ? L_.regionLabel(p) : go && go !== p ? go.address || "" : "";
    sh.setAttribute("aria-label", "行程詳情");
    sh.innerHTML = `
      <div class="sheet-head"><h2>${escIc(schedName(s))}</h2><button class="icon-btn" data-close aria-label="關閉">${IC("close")}</button></div>
      <div class="status-line"><span class="sv-when">${s.date ? esc(dayLabel(s.date)) + " " : ""}${time}</span>${tz ? `<span class="paren">（${esc(tz)}）</span>` : ""}
        ${p && p.must_go ? `<span class="badge b-must">${IC("star", "fill")}必去</span>` : ""}${keyMarks(s).map(([k, t]) => `<span class="badge ${k === "flag" ? "b-core" : "b-expect"}">${IC(k)}${t}</span>`).join("")}</div>
      ${where ? `<div class="d-meta">${esc(where)}</div>` : ""}
      ${lines.length ? `<div class="d-block">
        <div class="d-label">${IC("note")}備註</div>
        <ul class="sv-lines">${lines.map(l => `<li>${placeLinks(/https?:\/\//.test(l) ? linkify(l) : richText(l, { lead: true, times: true }))}</li>`).join("")}</ul>
      </div>` : ""}
      ${p ? `<div class="d-block d-hours">
        <div class="d-label">${IC("clock")}營業${dayBadge}</div>
        ${p.hours ? `<div class="d-text">${richText(p.hours, { times: true })}</div>` : '<div class="small">（沒有營業時間資料）</div>'}
        ${p.closed ? `<div class="d-text d-closed"><span class="d-sub">公休</span>${richText(p.closed)}</div>` : ""}
      </div>` : ""}
      ${p || s.url || s.tool_id ? `<div class="d-block d-links">
        ${p ? `<a href="#" class="maps-link" data-pid="${esc(p.id)}">${IC("info")}地點詳情（特色、注意事項）</a>` : ""}
        ${s.url ? `<a class="maps-link" href="${esc(s.url)}" target="_blank" rel="noopener">${IC("external")}打開連結</a>` : ""}
        ${schedToolHtml(s)}
      </div>` : ""}
      <div class="d-bar">
        ${go ? `<a class="d-go" href="${esc(L_.navUrl(go))}" target="_blank" rel="noopener">${IC("nav")}導航</a>` : ""}
        <button class="d-bb" data-sedit>${IC("edit")}<span>編輯</span></button>
      </div>`;
  }

  /* 新增／編輯一項 */
  let editingSid = null;
  function openSchedEdit(id, preset) {
    editingSid = id;
    schedViewId = null;
    const s = id ? window.Store.schedule().find(x => x.id === id) : (preset || null);
    if (id && !s) return;
    const days = tripDays();
    // 新增時日期預設「查看日期」（是旅程中的某一天時），和上方顯示的一致（2026-12-05 UI 評估）
    const viewDay = ymd(state.date);
    const date = s && s.date ? s.date : days.includes(viewDay) ? viewDay : (days.find(d => d >= ymd(new Date())) || days[0] || ymd(new Date()));
    const places = tripItems().filter(it => !it.archived).sort((a, b) => nameOf(a).localeCompare(nameOf(b), "ja"));
    const base = tripBase();
    if (overlay !== "sched") showOverlay("sched");
    $("#schedSheet").setAttribute("aria-label", id ? "編輯行程" : "新增行程");
    $("#schedSheet").scrollTop = 0;
    $("#schedSheet").innerHTML = `
      <div class="sheet-head"><h2>${id ? "編輯行程" : "新增行程"}</h2><button class="icon-btn" data-close aria-label="關閉">${IC("close")}</button></div>
      <form id="schedForm" class="edit-grid">
        <div class="field"><label>日期</label><input type="date" name="date" value="${esc(date)}" required></div>
        <div class="field"><label>時間（可空）</label><div class="time-row"><input type="time" name="start" value="${esc(s && s.start || "")}"> ～ <input type="time" name="end" value="${esc(s && s.end || "")}"></div></div>
        <div class="field"><label>目的地</label><select name="poi_id"><option value="">（不連結地點）</option>
          ${base ? `<option value="__base" ${s && s.base && !s.poi_id ? "selected" : ""}>住宿：${esc(base.name)}</option>` : ""}
          ${s && s.dest && s.dest.name ? `<option value="__dest" ${!s.poi_id && !s.base ? "selected" : ""}>${esc(s.dest.name)}</option>` : ""}
          ${placeGroups(places).map(([label, list]) => `<optgroup label="${esc(label)}">${list.map(it => `<option value="${esc(it.id)}" ${s && s.poi_id === it.id ? "selected" : ""}>${esc(nameOf(it))}${it.must_go ? "（必去）" : ""}</option>`).join("")}</optgroup>`).join("")}</select>
          <div class="sched-warn" id="schedWarn" hidden></div></div>
        <div class="field"><label>時間是哪裡的時間</label><select name="tz">
          ${[DEFAULT_TZ, "Asia/Taipei"].map(z => `<option value="${z}" ${((s && s.tz) || DEFAULT_TZ) === z ? "selected" : ""}>${TZ_LABEL[z]}</option>`).join("")}</select></div>
        <div class="field"><label>標題（沒連結地點時必填，例：下飛機）</label><input name="title" value="${esc(s && s.title || "")}"></div>
        <div class="field"><label>備註</label><textarea name="note">${esc(s && s.note || "")}</textarea></div>
        <div class="field"><label>連結（可空，例：參考文章）</label><input name="url" type="url" inputmode="url" value="${esc(s && s.url || "")}" placeholder="https://"></div>
        <div class="field"><label>${IC("toolbox")}推薦工具（可空，連到工具清單）</label><select name="tool_id"><option value="">（不連結工具）</option>
          ${window.Store.tools().map(t => `<option value="${esc(t.id)}" ${s && s.tool_id === t.id ? "selected" : ""}>${esc(t.title || "（未命名）")}</option>`).join("")}</select></div>
        <label class="check-row"><input type="checkbox" name="pin" ${s && s.pin ? "checked" : ""}> ${IC("pin-top")}置頂在當天最上面</label>
        <div class="sheet-foot">
          ${id ? '<button type="button" class="btn danger" data-del>刪除</button><button type="button" class="btn" data-back>取消</button>' : ""}
          <button type="submit" class="btn primary">儲存</button>
        </div>
      </form>`;
    schedWarn();
  }
  /* 新增行程的地點選單依地區分組（2026-12-07 第二次人格測試 C7）：「區市 › 車站」一組，依名稱排（同一區市會排在一起），
     組內必去在前、再依名稱 */
  function placeGroups(places) {
    const m = new Map();
    places.forEach(it => { const mu = L_.regionKeys(it).r.muni, lb = L_.regionLabel(it), k = lb.startsWith(mu) ? lb : mu + " › " + lb; if (!m.has(k)) m.set(k, []); m.get(k).push(it); });
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "ja"))
      .map(([k, list]) => [k, list.sort((a, b) => (b.must_go ? 1 : 0) - (a.must_go ? 1 : 0) || nameOf(a).localeCompare(nameOf(b), "ja"))]);
  }
  // 選好地點和日期就提醒公休，不用等存檔後才在行程上看到
  function schedWarn() {
    const f = $("#schedForm"), w = $("#schedWarn");
    if (!f || !w) return;
    const it = f.poi_id.value && !f.poi_id.value.startsWith("__") ? getItem(f.poi_id.value) : null;
    const c = it && f.date.value ? L_.closedOn(it, new Date(f.date.value + "T00:00:00")) : null;
    const bad = c && (c.level === "closed" || c.level === "gone" || c.level === "maybe");
    w.hidden = !bad;
    if (bad) {
      w.className = "sched-warn " + (c.level === "maybe" ? "b-maybe" : "b-closed");
      w.innerHTML = `${IC(c.level === "maybe" ? "question" : "closed")}${esc(L_.dateLabel(new Date(f.date.value + "T00:00:00")))}${esc(c.text || "公休")}${it.closed ? `<span class="paren">（公休：${esc(it.closed)}）</span>` : ""}`;
    }
  }
  $("#schedSheet").addEventListener("change", e => { if (e.target.name === "poi_id" || e.target.name === "date") schedWarn(); });
  $("#schedSheet").addEventListener("click", e => {
    if (e.target.closest("[data-close]")) { closeOverlay(); return; }
    if (e.target.closest("[data-go]")) return;
    // 行程詳情的按鈕
    if (e.target.closest("[data-sedit]") && schedViewId) { openSchedEdit(schedViewId); return; }
    if (e.target.closest("[data-back]") && editingSid) { openSchedView(editingSid); return; }
    const pl = e.target.closest("[data-pid]"); if (pl) { e.preventDefault(); openDetail(pl.dataset.pid); return; }
    const tl = e.target.closest("[data-tool]"); if (tl) { closeOverlay(); openTool(tl.dataset.tool); return; }
    if (e.target.closest("[data-del]") && editingSid) {
      if (!confirm("刪除這一項行程？")) return;
      window.Store.removeSched(editingSid);
      closeOverlay(); toast("已刪除");
    }
  });
  $("#schedSheet").addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target;
    const pick = f.poi_id.value || "";
    const v = { date: f.date.value, start: f.start.value || "", end: f.end.value || "", poi_id: pick.startsWith("__") ? "" : pick, title: f.title.value.trim(), note: f.note.value.trim() };
    v.base = pick === "__base";
    if (pick === "") v.dest = null;              // 選「不連結地點」＝連自訂地點也拿掉
    const tz = f.tz.value || DEFAULT_TZ;
    v.tz = tz === DEFAULT_TZ ? null : tz;
    v.url = f.url.value.trim();
    if (v.url && !/^https?:\/\//i.test(v.url)) v.url = "https://" + v.url;
    v.pin = f.pin.checked;
    v.tool_id = f.tool_id.value || null;
    if (!v.date) { alert("請選日期"); return; }
    if (!v.poi_id && !v.title && !(v.pin && v.url)) { alert("請選一個地點，或填標題"); return; }
    const old = editingSid && window.Store.schedule().find(x => x.id === editingSid);
    if (!old || old.date !== v.date || old.start !== v.start) v.order = orderFor(v.date, v.start, editingSid);
    if (!old && schedPlan === "suggest") v.plan = "suggest";   // 在建議行程裡新增的，留在建議行程
    if (old) window.Store.patchSched(editingSid, v); else window.Store.addSched(v);
    // 改舊的：存完回到那一項的詳情；新增的：關掉
    if (old) openSchedView(editingSid); else closeOverlay();
    toast("已儲存");
  });

  /* 匯出到手機行事曆（.ics）：每一項有時間的行程一個事件，鬧鐘＝前一個地點到這裡的交通粗估＋10 分（不知道就 40 分前） */
  function icsText(s) { return String(s || "").replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n"); }
  function icsTime(date, time) { return date.replace(/-/g, "") + "T" + time.replace(":", "") + "00"; }
  function exportIcs() {
    const all = planSched().filter(s => s.date && s.start);
    if (!all.length) { alert("還沒有排定時間的行程。"); return; }
    const stamp = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
    const lines = ["BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//trip-planner//schedule//ZH", "CALSCALE:GREGORIAN",
      "BEGIN:VTIMEZONE", "TZID:Asia/Tokyo", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0900", "TZOFFSETTO:+0900", "TZNAME:JST", "END:STANDARD", "END:VTIMEZONE",
      "BEGIN:VTIMEZONE", "TZID:Asia/Taipei", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:+0800", "TZOFFSETTO:+0800", "TZNAME:CST", "END:STANDARD", "END:VTIMEZONE"];
    all.forEach(s => {
      const p = schedNavTarget(s);
      const before = daySorted(s.date).filter(x => (x.order || 0) < (s.order || 0)).reverse().map(schedNavTarget).find(x => x && x.coord);
      const travel = p && p.coord && before ? L_.travelMinutes(before.coord, p.coord) : null;
      const lead = travel != null ? travel + LEAD_BUFFER : 40;
      const startAt = schedAt(s, "start"), endAt = schedAt(s, "end");
      lines.push("BEGIN:VEVENT", "UID:" + s.id + "@trip-planner", "DTSTAMP:" + stamp,
        `DTSTART;TZID=${schedTz(s, "start")}:` + icsTime(s.date, s.start),
        // 結束時間：有填就用該時區的時間（跨午夜算隔天）；沒填就 1 小時
        endAt ? `DTEND;TZID=${schedTz(s, "end")}:` + icsTime(endAt < startAt ? ymd(new Date(Date.parse(s.date + "T00:00:00Z") + 86400000)) : s.date, s.end) : "DURATION:PT1H",
        "SUMMARY:" + icsText(schedName(s)));
      if (p && p.address) lines.push("LOCATION:" + icsText(p.address));
      lines.push("DESCRIPTION:" + icsText([s.note, p && p.cautions ? "注意：" + p.cautions : "", p ? "導航：" + L_.navUrl(p) : ""].filter(Boolean).join("\n")),
        "BEGIN:VALARM", "ACTION:DISPLAY", "TRIGGER:-PT" + lead + "M", "DESCRIPTION:" + icsText("該出發了：" + schedName(s)), "END:VALARM", "END:VEVENT");
    });
    lines.push("END:VCALENDAR");
    saveFile(lines.join("\r\n"), fileName("排程", "ics"), "text/calendar");
  }

  /* ---------------- 旅遊工具清單（所有旅程共用：退稅、交通、翻譯等 App 與說明） ---------------- */
  // 內文裡的網址變成可以點的連結（先跳脫再轉換）
  const linkify = text => escIc(text).replace(/https?:\/\/[^\s<>"'）)]+/g, u => `<a href="${u}" target="_blank" rel="noopener">${u}</a>`);
  const linksToText = links => (links || []).map(l => (l.label ? l.label + "｜" : "") + l.url).join("\n");
  const textToLinks = text => String(text || "").split(/\r?\n/).map(s => s.trim()).filter(Boolean).map(line => {
    const i = line.search(/https?:\/\//);
    if (i < 0) return null;
    return { label: line.slice(0, i).replace(/[｜|:：\s]+$/, "").trim(), url: line.slice(i).trim() };
  }).filter(Boolean);
  let editingTool = null;
  /* 樹狀分支（工具的 tree 欄位）：每個節點 { t: 標題, k: 類型, d: 內文, c: [子節點] }，點選展開。
     k：fork＝分支（多選一）、opt＝其中一個方案、step＝步驟、flow＝流程、gear＝必須設備、warn＝注意事項、info＝說明 */
  const TREE_BADGE = { fork: "分支", flow: "流程", gear: "設備", warn: "注意" };
  const treeOpen = new Set();   // 展開中的節點（重畫時保留）
  function treeHtml(nodes, path) {
    return `<ul class="tree">${nodes.map((n, i) => {
      const p = path + "." + i, kids = Array.isArray(n.c) ? n.c : [], k = esc(n.k || "info");
      const head = (TREE_BADGE[n.k] ? `<span class="tbadge">${TREE_BADGE[n.k]}</span>` : "") + `<span class="tnode-t">${placeLinks(escIc(n.t))}</span>`;
      const body = (n.d ? `<div class="tnode-d">${placeLinks(linkify(n.d))}</div>` : "") + (kids.length ? treeHtml(kids, p) : "");
      if (!body) return `<li><div class="tnode tleaf tk-${k}">${head}</div></li>`;
      return `<li><details class="tnode tk-${k}" data-tp="${esc(p)}" ${treeOpen.has(p) ? "open" : ""}><summary>${head}</summary>${body}</details></li>`;
    }).join("")}</ul>`;
  }
  function renderTools() {
    placeRe = null;
    const list = window.Store.tools();
    const open = state.toolOpen || {};
    $("#toolsView").innerHTML = `
      <div class="tools-head"><h2>${IC("toolbox")}旅遊工具清單</h2><button class="btn" data-t="add">＋ 新增工具</button></div>
      ${tipsHtml(["旅遊會用到的 App、網站、說明和勾選清單，每個旅程都看得到。", `${IC("target")}目標清單只列目前旅程。`])}
      ${goalsHtml()}
      ${list.length > 1 ? `<div class="tree-tools"><span class="small tool-count">工具 ${list.length} 個</span><button class="link-btn" data-tcx="open">全部展開</button><button class="link-btn" data-tcx="close">全部收合</button></div>` : ""}
      ${list.length ? list.map(t => `<details class="panel tool-card" data-tid="${esc(t.id)}" ${open[t.id] ? "open" : ""}>
        <summary>
          <div class="tool-title">${escIc(t.title || "（未命名）")}</div>
          <div class="tool-meta">${[t.category, t.country].filter(Boolean).map(x => `<span class="badge b-tool">${esc(x)}</span>`).join(" ")}${clCount(t)}${t.checked ? `<span class="small">查證 ${esc(t.checked)}</span>` : ""}</div>
        </summary>
        ${checklistHtml(t)}
        ${(t.links || []).length ? `<div class="tool-links">${t.links.map(l => `<a class="btn tool-link" href="${esc(l.url)}" target="_blank" rel="noopener">${IC("external")}${esc(l.label || l.url)}</a>`).join("")}</div>` : ""}
        ${toolImagesHtml(t)}
        ${Array.isArray(t.tree) && t.tree.length ? `<div class="tool-tree">
          <div class="tree-tools"><button class="link-btn" data-tx="open">全部展開</button><button class="link-btn" data-tx="close">全部收合</button></div>
          ${treeHtml(t.tree, t.id)}</div>` : ""}
        ${t.content ? `<div class="tool-content">${placeLinks(linkify(t.content))}</div>` : ""}
        ${t.source ? `<p class="small">來源：${t.source_url ? `<a href="${esc(t.source_url)}" target="_blank" rel="noopener">${esc(t.source)}</a>` : esc(t.source)}</p>` : ""}
        <div class="tool-foot"><button class="link-btn" data-t="edit">編輯</button></div>
      </details>`).join("") : emptyHtml("還沒有工具。按「＋ 新增工具」，把會用到的 App、網站和清單記下來。")}`;
    // 私人空間的圖：取臨時網址後顯示，點圖可開原圖；取不到（未登入、本機模式）就隱藏
    $("#toolsView").querySelectorAll("img[data-storage]").forEach(img => {
      window.Store.photoUrl(img.dataset.storage).then(u => {
        const fig = img.closest("figure");
        if (!u) { if (fig) fig.remove(); return; }
        img.src = u;
        const a = img.closest("a"); if (a) a.href = u;
      });
    });
  }
  /* 工具的勾選清單（checklist 欄位）：[{ t: 項目, g: 分組（可空）, done: true }]，例：出發前清單、行李清單 */
  const clList = t => Array.isArray(t.checklist) ? t.checklist.filter(x => x && x.t) : [];
  function clCount(t) {
    const list = clList(t); if (!list.length) return "";
    const done = list.filter(x => x.done).length;
    return `<span class="badge ${done === list.length ? "b-done" : "b-tool"}">${IC("box-check")}${done}/${list.length}</span>`;
  }
  function checklistHtml(t) {
    const list = clList(t); if (!list.length) return "";
    const done = list.filter(x => x.done).length;
    const groups = new Map();
    t.checklist.forEach((x, i) => { if (!x || !x.t) return; const g = x.g || ""; if (!groups.has(g)) groups.set(g, []); groups.get(g).push({ x, i }); });
    return `<div class="checklist">
      <div class="cl-progress"><div class="cl-bar"><span style="width:${Math.round(done / list.length * 100)}%"></span></div>
        <span class="small">${done}/${list.length}</span><button class="link-btn" data-clreset ${done ? "" : "disabled"}>全部取消勾選</button></div>
      ${[...groups].map(([g, rows]) => `${g ? `<div class="cl-group">${esc(g)}<small>${rows.filter(r => r.x.done).length}/${rows.length}</small></div>` : ""}
        ${rows.map(({ x, i }) => `<label class="cl-item ${x.done ? "done" : ""}"><input type="checkbox" data-cli="${i}" ${x.done ? "checked" : ""}><span>${linkify(x.t)}</span></label>`).join("")}`).join("")}
      <form class="cl-add" data-cladd><input name="item" placeholder="新增項目…" autocomplete="off" enterkeyhint="done"><button class="btn" type="submit">＋</button></form>
    </div>`;
  }
  // 編輯：每行一項；「## 名稱」開始一組；已勾選的項目（同組同名）保留勾選
  function clToText(list) {
    let g = null;
    return (list || []).filter(x => x && x.t).map(x => ((x.g || "") !== g ? ((g = x.g || "") ? "## " + g + "\n" : "") : "") + x.t).join("\n");
  }
  function textToCl(text, old) {
    const was = new Set((old || []).filter(x => x && x.done).map(x => (x.g || "") + "\u0000" + x.t));
    let g = "";
    return text.split(/\r?\n/).map(s => s.trim()).filter(Boolean).flatMap(s => {
      if (/^##\s*/.test(s)) { g = s.replace(/^##\s*/, ""); return []; }
      const o = { t: s }; if (g) o.g = g; if (was.has(g + "\u0000" + s)) o.done = true;
      return [o];
    });
  }
  function patchChecklist(id, fn) {
    const t = window.Store.tools().find(x => x.id === id); if (!t) return;
    const list = (Array.isArray(t.checklist) ? t.checklist : []).map(x => Object.assign({}, x));
    fn(list);
    window.Store.patchTool(id, { checklist: list });
  }

  // 工具的圖片（images 欄位）：[{ storage: 私人空間路徑 或 url: 網址, caption }]，整張顯示不裁切
  function toolImagesHtml(t) {
    const imgs = (Array.isArray(t.images) ? t.images : []).filter(p => p && (p.url || p.storage));
    if (!imgs.length) return "";
    return `<div class="tool-images">${imgs.map(p => `<figure class="tool-image">
      <a ${p.url ? `href="${esc(p.url)}"` : ""} target="_blank" rel="noopener"><img ${p.url ? `src="${esc(p.url)}"` : `data-storage="${esc(p.storage)}"`} alt="${esc(p.caption || t.title || "")}" loading="lazy" referrerpolicy="no-referrer" onerror="this.closest('figure').remove()"></a>
      ${p.caption ? `<figcaption>${esc(p.caption)}</figcaption>` : ""}</figure>`).join("")}</div>`;
  }
  $("#toolsView").addEventListener("change", e => {
    const cb = e.target.closest("[data-cli]"); if (!cb) return;
    const id = cb.closest("[data-tid]").dataset.tid, i = +cb.dataset.cli, on = cb.checked;
    patchChecklist(id, list => { if (!list[i]) return; if (on) list[i].done = true; else delete list[i].done; });
  });
  $("#toolsView").addEventListener("submit", e => {
    const f = e.target.closest("[data-cladd]"); if (!f) return;
    e.preventDefault();
    const text = f.item.value.trim(); if (!text) return;
    patchChecklist(f.closest("[data-tid]").dataset.tid, list => list.push({ t: text, g: "自己加的" }));
    toast("已新增：" + text);
  });
  $("#toolsView").addEventListener("click", e => {
    if (e.target.closest("[data-go]")) return;
    if (goalClick(e)) return;
    const pl = e.target.closest("[data-pid]"); if (pl) { e.preventDefault(); openDetail(pl.dataset.pid); return; }
    const cr = e.target.closest("[data-clreset]");
    if (cr) {
      if (confirm("把這份清單全部取消勾選？（下一趟旅行再用一次）")) patchChecklist(cr.closest("[data-tid]").dataset.tid, list => list.forEach(x => delete x.done));
      return;
    }
    // 樹狀節點：click 先於 details 切換，所以 open 還是切換前的狀態
    const ts = e.target.closest(".tnode > summary");
    if (ts && !e.target.closest("a")) {
      const d = ts.parentElement;
      if (d.open) treeOpen.delete(d.dataset.tp); else treeOpen.add(d.dataset.tp);
      return;
    }
    const tx = e.target.closest("[data-tx]");
    if (tx) {
      tx.closest(".tool-tree").querySelectorAll("details.tnode").forEach(d => {
        d.open = tx.dataset.tx === "open";
        if (d.open) treeOpen.add(d.dataset.tp); else treeOpen.delete(d.dataset.tp);
      });
      return;
    }
    // 工具卡片全部展開／收合（2026-12-23）
    const tcx = e.target.closest("[data-tcx]");
    if (tcx) {
      const o = tcx.dataset.tcx === "open", next = {};
      $("#toolsView").querySelectorAll("details.tool-card").forEach(d => { d.open = o; next[d.dataset.tid] = o; });
      state.toolOpen = Object.assign({}, state.toolOpen, next);
      return;
    }
    const sum = e.target.closest(".tool-card > summary");
    if (sum && !e.target.closest("a")) {
      const id = sum.parentElement.dataset.tid;
      state.toolOpen = Object.assign({}, state.toolOpen, { [id]: !sum.parentElement.open });
      return;
    }
    const b = e.target.closest("[data-t]"); if (!b) return;
    if (b.dataset.t === "add") openToolEdit(null);
    if (b.dataset.t === "edit") openToolEdit(b.closest("[data-tid]").dataset.tid);
  });
  function openToolEdit(id) {
    editingTool = id;
    const t = id ? window.Store.tools().find(x => x.id === id) : null;
    if (id && !t) return;
    showOverlay("tool");
    $("#toolSheet").innerHTML = `
      <div class="sheet-head"><h2>${t ? "編輯工具" : "新增工具"}</h2><button class="icon-btn" data-close aria-label="關閉">${IC("close")}</button></div>
      <form id="toolForm" class="edit-grid">
        <div class="field"><label>名稱</label><input name="title" required value="${esc(t && t.title || "")}" placeholder="例：日本退稅新制"></div>
        <div class="field"><label>分類（可空，例：退稅、交通、翻譯）</label><input name="category" value="${esc(t && t.category || "")}"></div>
        <div class="field"><label>國家（可空）</label><input name="country" value="${esc(t && t.country || "")}" placeholder="例：日本"></div>
        <div class="field"><label>下載／網站連結（每行一個：名稱｜網址）</label><textarea name="links" rows="5" placeholder="Global Blue（iPhone）｜https://apps.apple.com/...">${esc(linksToText(t && t.links))}</textarea></div>
        <div class="field"><label>內文</label><textarea name="content" rows="10">${esc(t && t.content || "")}</textarea></div>
        <div class="field"><label>勾選清單（可空；每行一項，「## 名稱」開始一組）</label><textarea name="checklist" rows="8" placeholder="## 證件&#10;護照&#10;## 電子產品&#10;行動電源">${esc(clToText(t && t.checklist))}</textarea></div>
        <div class="field"><label>來源（可空）</label><input name="source" value="${esc(t && t.source || "")}"></div>
        <div class="field"><label>來源網址（可空）</label><input name="source_url" type="url" value="${esc(t && t.source_url || "")}"></div>
        <div class="sheet-foot">
          ${t ? '<button type="button" class="btn danger" data-del>刪除</button>' : ""}
          <button type="submit" class="btn primary">儲存</button>
        </div>
      </form>`;
  }
  $("#toolSheet").addEventListener("click", e => {
    if (e.target.closest("[data-close]")) { closeOverlay(); return; }
    if (e.target.closest("[data-del]") && editingTool) {
      if (!confirm("刪除這個工具？")) return;
      window.Store.removeTool(editingTool);
      closeOverlay(); toast("已刪除");
    }
  });
  $("#toolSheet").addEventListener("submit", e => {
    e.preventDefault();
    const f = e.target;
    const v = { title: f.title.value.trim(), category: f.category.value.trim(), country: f.country.value.trim(),
      links: textToLinks(f.links.value), content: f.content.value.trim(), source: f.source.value.trim(), source_url: f.source_url.value.trim() };
    const old = editingTool ? (window.Store.tools().find(x => x.id === editingTool) || {}).checklist : null;
    const cl = textToCl(f.checklist.value, old);
    if (cl.length || (Array.isArray(old) && old.length)) v.checklist = cl;
    if (!v.title) { alert("請填名稱"); return; }
    if (editingTool) window.Store.patchTool(editingTool, v); else window.Store.addTool(v);
    closeOverlay(); toast("已儲存");
  });

  /* ---------------- 更多 ---------------- */
  let installEvt = null;
  window.addEventListener("beforeinstallprompt", e => { e.preventDefault(); installEvt = e; if (state.tab === "more") renderMore(); });
  function platform() {
    const ua = navigator.userAgent;
    if (/iPhone|iPad|iPod/.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1)) return "ios";
    if (/Android/.test(ua)) return "android";
    return "desktop";
  }
  function isStandalone() { return window.matchMedia("(display-mode: standalone)").matches || navigator.standalone === true; }

  /* 外觀，只存在這台裝置。兩個設定：
     風格只剩繪本（2026-12-07 使用者決定收掉「經典」）；舊的 tripapp.style 設定不再讀
     明暗 tripapp.theme：auto＝跟隨系統、light、dark
     index.html 開頭有同樣的判斷，畫面出現前先套用 */
  const MODES = [["auto", "跟隨系統"], ["light", "淺色"], ["dark", "深色"]];
  const EHON_FONT = "https://fonts.googleapis.com/css2?family=Huninn&display=swap";
  function modeNow() { const t = LS.get("tripapp.theme", "auto"); return t === "light" || t === "dark" ? t : "auto"; }
  const darkMq = window.matchMedia ? window.matchMedia("(prefers-color-scheme: dark)") : null;
  function applyTheme() {
    const root = document.documentElement, mode = modeNow();
    root.setAttribute("data-style", "ehon");
    if (mode === "auto") root.removeAttribute("data-theme"); else root.setAttribute("data-theme", mode);
    if (!document.getElementById("ehonFont")) {
      const l = document.createElement("link");
      l.rel = "stylesheet"; l.id = "ehonFont"; l.href = EHON_FONT;
      document.head.appendChild(l);
    }
    // 手機狀態列顏色跟著外觀
    const dark = mode === "dark" || (mode === "auto" && darkMq && darkMq.matches);
    const meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.content = dark ? "#24211F" : "#FFFCF6";
  }
  applyTheme();
  if (darkMq && darkMq.addEventListener) darkMq.addEventListener("change", applyTheme);

  function renderMore() {
    const S = window.Store;
    const items = tripItems();
    const must = items.filter(x => x.must_go).length;
    const arch = items.filter(x => x.archived).length;
    const p = platform();
    const installSteps = isStandalone() ? `<p>${IC("check")}已經是安裝後的 App 模式。</p>`
      : p === "ios" ? `<ol class="steps"><li>用 <b>Safari</b> 打開這個網址</li><li>點下方的「分享」按鈕 ${IC("share")}</li><li>選「<b>加入主畫面</b>」→「新增」</li></ol>`
      : p === "android" ? (installEvt ? `<button class="btn primary" data-m="install">安裝 App</button>` :
        `<ol class="steps"><li>用 <b>Chrome</b> 打開這個網址</li><li>點右上角「⋮」</li><li>選「<b>安裝應用程式</b>」或「加到主畫面」</li></ol>`)
      : (installEvt ? `<button class="btn primary" data-m="install">安裝成電腦 App</button>` : `<p class="small">在手機上用 Safari（iPhone）或 Chrome（Android）打開這個網址即可安裝。</p>`);

    $("#moreView").innerHTML = `
      <div class="panel">
        <h3>資料同步</h3>
        ${S.mode === "local"
          ? `<p>${IC("device")}<b>本機模式</b>：資料只存在這個瀏覽器。</p>${tipsHtml(["接上雲端（Supabase）後，手機、電腦和 Claude 會使用同一份資料。", "設定方式見專案裡的 README。"])}`
          : `<p>${esc(S.status.text)}</p>${S.user ? `<p class="small">登入帳號：${esc(S.user.email || "")}</p>
             <div class="btn-col"><button class="btn" data-m="refresh">${IC("sync")}重新同步</button><button class="btn" data-m="logout">登出</button></div>` : ""}`}
      </div>
      <div class="panel">
        <h3>${esc(tripCfg().name)}</h3>
        <p>候選 ${items.length - arch} 筆（封存 ${arch} 筆）· 必去 ${must} 筆</p>
        <div class="btn-col">
          <button class="btn" data-m="trips">${IC("suitcase")}切換／新增旅程</button>
          <button class="btn" data-m="pick">${IC("book")}從地點資料庫加入</button>
          <button class="btn" data-m="add">＋ 新增候選地點</button>
          <button class="btn" data-m="export">${IC("download")}匯出 JSON（備份／交給 Claude）</button>
          <button class="btn" data-m="import">${IC("upload")}匯入 JSON</button>
        </div>
        <input type="file" id="importFile" accept="application/json,.json" hidden>
      </div>
      <div class="panel">
        <h3>外觀</h3>
        <div class="f-title">明暗</div>
        <div class="chips">${MODES.map(([v, label]) => `<button class="chip ${modeNow() === v ? "on" : ""}" data-m="theme" data-v="${v}">${label}</button>`).join("")}</div>
        <p class="small">只存在這台裝置。</p>
      </div>
      <div class="panel">
        <h3>安裝到手機主畫面</h3>
        ${installSteps}
      </div>
      <div class="panel small">
        旅行決策 v${APP_VERSION} · 地圖 © OpenStreetMap ·
        ${S.mode === "local" ? `初始資料 ${esc(window.SEED_EXPORTED_AT || "")}` : "雲端資料"}
      </div>`;
  }
  $("#moreView").addEventListener("click", async e => {
    const b = e.target.closest("[data-m]"); if (!b) return;
    const m = b.dataset.m;
    if (m === "refresh") { await window.Store.refresh(); toast("已重新同步"); }
    if (m === "logout") { if (confirm("確定要登出？")) await window.Store.signOut(); }
    if (m === "install" && installEvt) { installEvt.prompt(); installEvt = null; }
    if (m === "theme") { LS.set("tripapp." + m, b.dataset.v); applyTheme(); renderMore(); }
    if (m === "trips") openTrips();
    if (m === "pick") openPicker();
    if (m === "add") addItem();
    if (m === "export") exportJson();
    if (m === "import") $("#importFile").click();
  });
  $("#moreView").addEventListener("change", e => {
    if (e.target.id === "importFile" && e.target.files[0]) importJson(e.target.files[0]);
  });

  function addItem() {
    const name = (window.prompt("新地點名稱：") || "").trim();
    if (!name) return;
    // 先找有沒有同名的（2026-12-03 測試 I-01）：比對名稱、簡稱、去掉括號說明的名稱
    const q = L_.norm(name);
    const same = x => [x.name, x.name_clean, (x.name || "").replace(/（.*?）|\(.*?\)/g, "")].some(n => n && L_.norm(n) === q);
    const inTrip = tripItems().find(same);
    if (inTrip) {
      if (confirm(`「${nameOf(inTrip)}」已經在這個旅程的清單裡。\n按「確定」打開它（又看到別人推薦，可以在「目標」下面按「＋1」）；按「取消」仍然新增一筆。`)) { openDetail(inTrip.id); return; }
    } else {
      const inDb = window.Store.places().find(same);
      if (inDb && confirm(`地點資料庫裡已經有「${nameOf(inDb)}」（以前查證過）。\n按「確定」直接加進這個旅程；按「取消」另外新增一筆。`)) {
        window.Store.addToTrip(inDb.id); toast("已從資料庫加入：" + nameOf(inDb)); return;
      }
    }
    // 順便寫為什麼想去（2026-12-07 第二次人格測試 C8）：存進「我的備註」，是使用者自己的話
    const why = window.prompt("為什麼想去？（選填，會存在「我的備註」）", "");
    const it = {
      id: L_.newId(), trip: state.trip, name, name_clean: name, region: "未分類待確認", region_note: null,
      category: "", is_food: false, tags: [], goals: [], must_go: false,
      gm_score: null, gm_note: "", gm_tier: null, tabelog_score: null, tabelog_note: "", tabelog_tier: null,
      hours: "", closed: "", verify: "🔴未驗證（新增，尚未查證）", status: "候選（剛新增）", confidence: "",
      address: "", notes: "", cautions: "", user_notes: (why || "").trim(), source: "使用者手動新增", coord: null, archived: false
    };
    it.maps_url = L_.mapsUrl(it);
    window.Store.add(it);
    openDetail(it.id);
    toast("已新增；可以請 Claude 幫忙查證並補上座標");
  }

  async function exportJson() {
    const items = tripItems().map(x => { const o = Object.assign({}, x); delete o._v; return o; });
    const payload = { exported_at: new Date().toISOString(), tool_version: "app-" + APP_VERSION, trip: state.trip,
      note: "旅行決策 App 匯出資料。欄位依 Claude outputs/schema.json。", items };
    await saveFile(JSON.stringify(payload, null, 1), fileName("候選資料", "json"), "application/json");
  }

  function importJson(file) {
    const r = new FileReader();
    r.onload = () => {
      let parsed;
      try { parsed = JSON.parse(r.result); } catch (e) { alert("檔案不是有效的 JSON。"); return; }
      const incoming = Array.isArray(parsed) ? parsed : (parsed.items || []);
      if (!incoming.length) { alert("檔案裡找不到地點資料。"); return; }
      // 比對整個地點資料庫：以前旅程查證過的地點直接加進這個旅程，不重複建立
      const key = it => L_.norm(it.name_clean || it.name) + "|" + L_.norm(it.address);
      const inTrip = new Map(window.Store.items().map(x => [x.id, x]));
      const all = window.Store.places().map(p => inTrip.get(p.id) || p);
      const byId = new Map(all.map(x => [x.id, x])), byKey = new Map(all.map(x => [key(x), x]));
      const updates = [], adds = [], joins = [];
      const pending = new Set();   // 這次要新增的；同一個檔案後面又出現同一個地點時，併進這筆（2026-12-03 測試 I-02）
      let dup = 0, noName = 0;
      incoming.forEach(inc => {
        if (!inc || typeof inc !== "object") { noName++; return; }
        const ex = (inc.id && byId.get(inc.id)) || byKey.get(key(inc));
        if (ex && pending.has(ex)) {
          dup++;
          Object.keys(inc).forEach(k => { if (k !== "id" && inc[k] != null && inc[k] !== "") ex[k] = inc[k]; });
          return;
        }
        // 名稱必填（2026-12-03 測試 I-03）；已有的地點用 id 更新時可以不帶名稱
        if (!ex && !String(inc.name || inc.name_clean || "").trim()) { noName++; return; }
        if (ex && !inTrip.has(ex.id)) joins.push(ex.id);
        if (ex) {
          const fields = {};
          Object.keys(inc).forEach(k => {
            if (k === "id" || k === "_v" || inc[k] === undefined) return;
            if (["must_go", "archived"].includes(k) && inc[k] == null) return;   // 沒給值就保留你填的
            if (JSON.stringify(inc[k]) !== JSON.stringify(ex[k])) fields[k] = inc[k];
          });
          if (Object.keys(fields).length) updates.push([ex.id, fields]);
        } else {
          const add = Object.assign({ id: L_.newId(), trip: state.trip, archived: false, must_go: false, tags: [], goals: [] }, inc);
          adds.push(add); pending.add(add);
          byKey.set(key(add), add); if (inc.id) byId.set(inc.id, add);
        }
      });
      const skipped = (dup ? `\n・檔案裡重複的 ${dup} 筆已合併，不另外新增` : "") + (noName ? `\n・沒有名稱的 ${noName} 筆不匯入` : "");
      if (!updates.length && !adds.length && !joins.length) { alert((noName && !dup ? "沒有可以匯入的資料。" : "資料都一樣，沒有需要更新的地方。") + skipped); return; }
      if (!confirm(`將更新 ${updates.length} 筆、新增 ${adds.length} 筆` + (joins.length ? `（其中 ${joins.length} 筆是資料庫裡已有的地點，直接加進這個旅程）` : "") + "，確定匯入？" + skipped)) return;
      joins.forEach(id => window.Store.addToTrip(id));
      updates.forEach(([id, f]) => window.Store.patch(id, f));
      adds.forEach(it => { if (!it.maps_url) it.maps_url = L_.mapsUrl(it); window.Store.add(it); });
      toast(`已更新 ${updates.length} 筆、新增 ${adds.length} 筆` + (joins.length ? `、從資料庫加入 ${joins.length} 筆` : ""));
    };
    r.readAsText(file);
  }

  /* ---------------- 分頁與整體重畫 ---------------- */
  function switchTab(tab) {
    state.tab = tab; persistUi();
    document.documentElement.dataset.tab = tab;
    document.querySelectorAll(".bottom-nav button").forEach(b => b.classList.toggle("active", b.dataset.tab === tab));
    ["map", "list", "schedule", "rec", "tools", "more"].forEach(t => $("#" + t + "View").classList.toggle("active", t === tab));
    $("#quickRow").hidden = tab !== "map" && tab !== "list";
    render();
    if (tab === "rec") recLocate();
    if (tab === "map" && map) setTimeout(() => map.invalidateSize(), 30);
  }
  document.querySelector(".bottom-nav").addEventListener("click", e => {
    const b = e.target.closest("[data-tab]"); if (b) switchTab(b.dataset.tab);
  });

  // 合併同一輪的多次重畫請求（不用 requestAnimationFrame：背景或省電時會被暫停）
  let renderQueued = false;
  function render() {
    if (renderQueued) return;
    renderQueued = true;
    setTimeout(() => {
      renderQueued = false;
      renderTop();
      renderFilters();
      if (state.tab === "map") renderMap();
      if (state.tab === "list") renderList();
      if (state.tab === "more") renderMore();
      if (state.tab === "schedule") renderSchedule();
      if (state.tab === "rec") renderRec();
      if (state.tab === "tools") renderTools();
      renderRemind();
      if (overlay === "detail") renderDetail();
      if (overlay === "sched" && schedViewId) renderSchedView();
      const st = window.Store.status.state;
      $("#loginScreen").hidden = st !== "login";
    });
  }
  function changed() { persistUi(); render(); }
  window.addEventListener("resize", () => render());

  /* ---------------- 登入 ---------------- */
  $("#loginForm").addEventListener("submit", async e => {
    e.preventDefault();
    $("#loginError").textContent = "";
    $("#loginSubmit").disabled = true;
    try { await window.Store.signIn($("#loginEmail").value.trim(), $("#loginPassword").value); $("#loginPassword").value = ""; }
    catch (err) { $("#loginError").textContent = /Invalid login/i.test(err.message) ? "Email 或密碼不正確" : ("登入失敗：" + err.message); }
    finally { $("#loginSubmit").disabled = false; }
  });

  /* ---------------- 啟動 ---------------- */
  $("#sortSel").value = state.sort;
  window.Store.onChange(() => {
    // 上次選的旅程不存在了（例如換了裝置）：改回預設旅程
    const all = window.Store.trips();
    if (all.length && !all.some(t => t.id === state.trip)) switchTrip((all.find(t => t.id === CFG.defaultTrip) || all[0]).id);
    render();
  });
  window.Store.init(state.trip).then(() => {
    switchTab(state.tab);
    // 上次停在「依距離」排序：重新取得位置（位置不跨次保存）
    if (state.sort === "dist") locate({ fly: false });
  });
  switchTab(state.tab);

  if ("serviceWorker" in navigator && /^https?:/.test(location.protocol)) {
    window.addEventListener("load", () => navigator.serviceWorker.register("sw.js").catch(e => console.warn("SW", e)));
  }
})();
