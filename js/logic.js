/* 純邏輯：評分、分類、篩選、當天公休判斷。不碰畫面，方便之後測試與沿用。
   評分規則（2026-11-22 使用者決定取消期待評分，分數只保留餐飲評分）：
   - 餐飲分數（comboScore）：只有餐飲類＝Google 評分＋Tabelog 評分（有幾個加幾個）
   - 期待度（expectation）、目標分數（goals[].exp）不再顯示也不再計分；舊資料留在資料庫不刪
   - 重複分數（repeatScore，2026-11-27 使用者決定）：目標「社群熱推」（n＝總共提到幾次；舊名「重複提及 ×N」）每重複一次 1 分＝N−1，所有類型都有
   - 期待度高（expect_high，2026-12-08 恢復）：只有普通／高，不計分；推薦時排前面
   - 必去是獨立標記，不進分數 */
(function () {
  "use strict";

  function round2(n) { return Math.round((n + Number.EPSILON) * 100) / 100; }
  function esc(s) {
    return (s == null ? "" : String(s)).replace(/[&<>"']/g, c =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }
  function norm(s) { return (s || "").toLowerCase().replace(/[\s　,，。()（）「」『』【】\-・]/g, ""); }

  /* 是否為餐飲類：2026-10-15 起類型是「大類／細類」，大類「餐廳」才算餐飲。
     舊格式（美食／咖啡／茶…）沿用第 8 版規則：主類型是「購物」一律不算。 */
  function deriveIsFood(category) {
    const segs = (category || "").split("／").map(s => s.replace(/（.*?）|\(.*?\)/g, "").trim()).filter(Boolean);
    if (segs[0] === "餐廳") return true;
    if (!segs.length || segs[0] === "購物" || segs[0] === "風景" || segs[0] === "景點") return false;
    return segs.some(s => ["美食", "咖啡", "茶", "甜點", "飲品", "茶屋", "茶館", "茶房", "茶寮"].includes(s) || /美食|咖啡|甜點/.test(s));
  }
  function gmTierOf(s) { return s == null ? null : s >= 4.5 ? "good" : s >= 4.0 ? "mid" : "bad"; }
  function tabelogTierOf(s) { return s == null ? null : s >= 3.5 ? "good" : s >= 3.0 ? "mid" : "bad"; }

  // 餐飲分數：Google＋Tabelog（非餐飲或兩個都沒有＝null）
  function comboScore(item) {
    if (!item.is_food) return null;
    const vals = [];
    if (typeof item.gm_score === "number") vals.push(item.gm_score);
    if (typeof item.tabelog_score === "number") vals.push(item.tabelog_score);
    if (!vals.length) return null;
    return round2(vals.reduce((a, b) => a + b, 0));
  }
  /* 目標：去這個地點要做什麼（2026-11-22 起只是清單，不計分；舊資料的 goals[].exp 忽略） */
  function goalList(item) {
    return (Array.isArray(item.goals) ? item.goals : [])
      .map(g => typeof g === "string" ? { name: g } : g)
      .filter(g => g && g.name);
  }
  // 還沒完成的目標（使用者在目標清單勾選完成的會帶 done: true；完成不影響分數）。
  // 社群熱推不是要完成的事（2026-12-03 使用者決定放到推薦分頁），不算在內
  function openGoals(item) { return goalList(item).filter(g => !g.done && !isHotGoal(g)); }
  function isHotGoal(g) { return g.name === HOT_GOAL || /^重複提及/.test(g.name); }
  function hasHot(item) { return goalList(item).some(isHotGoal); }
  /* 目標的大類（2026-12-21 使用者要求目標清單分「要吃的／要買的／要去的」）：
     目標有寫 kind 就照寫的；沒寫就看地點：餐廳＝要吃的、行動有「購物」＝要買的、其他＝要去的 */
  const GOAL_KINDS = [["eat", "要吃的"], ["buy", "要買的"], ["go", "要去的"]];
  function goalKind(g, item) {
    if (g && GOAL_KINDS.some(k => k[0] === g.kind)) return g.kind;
    if (groupKind(item) === "food") return "eat";
    return actsOf(item).includes("shop") ? "buy" : "go";
  }
  // 期待度（2026-12-08 恢復）：只有普通／高，不計分；使用者有特別說的才是高，推薦時排前面
  // 舊的 expectation（1–5 分）是 2026-11-22 取消的那套，不拿來判斷
  function isExpectHigh(item) { return item.expect_high === true; }
  /* 重複分數（2026-11-27 使用者決定「重複一次一分」）：總共提到 N 次，第一次不算，之後每重複一次 1 分＝N−1。
     2026-12-03 起目標統一叫「社群熱推」，次數放在目標的 n（{ name: "社群熱推", n: N }），只在清單卡片和詳情頁的分數顯示；
     舊名稱「重複提及 ×N」仍然讀得懂。沒有這個目標＝null。舊資料的 goals[].exp 不使用 */
  const HOT_GOAL = "社群熱推";
  function mentionCount(item) {
    let n = 0;
    for (const g of goalList(item)) {
      if (g.name === HOT_GOAL) n = Math.max(n, +g.n || 0);
      const m = /重複提及\s*[×xX＊*]\s*(\d+)/.exec(g.name);
      if (m) n = Math.max(n, +m[1]);
    }
    return n;
  }
  function repeatScore(item) {
    const n = mentionCount(item);
    return n >= 2 ? n - 1 : null;
  }

  /* 分類（2026-12-07 使用者決定，取代 2026-10-15 的「大類／細類」單選）：
     - 大類只有「景點」和「餐廳」。
     - 餐廳：類型寫「餐廳／業態」，業態是店的主要生意，單選（FOOD_TYPES）。行動固定是「用餐」。
     - 景點（含商店）：兩組可以複選的標籤，存在 acts、traits（都是中文字的陣列）。
       行動 acts：散步、購物。性質 traits：室內／戶外＋古蹟、百貨…（TRAITS）。
     - 不要「散步・室內」這種複合標籤，一個標籤一個意思。
     - 還沒重新分類的舊資料（「風景／神社寺院」這種）照下面的 LEGACY 自動對應，畫面一樣能用。
     - class_src 是「AI暫填」時，詳情頁會標出來；使用者在 App 裡改過分類就清掉。 */
  // 茶飲、中華、異國：使用者 2026-12-07 加的（中華、異國參考 Google Maps 的店家類別：中華料理店／インド・中東・ブラジル料理店）
  const FOOD_TYPES = ["拉麵", "和食", "燒肉", "居酒屋", "西餐", "中華", "異國", "咖啡", "茶飲", "甜點", "小吃"];
  const LIGHT_FOOD = ["咖啡", "茶飲", "甜點"];
  // 行動：id 沿用舊的大類 id（篩選設定、卡片顏色都認得）
  const GROUPS = [
    { id: "sight", label: "散步", subs: [] },
    { id: "shop", label: "購物", subs: [] },
    { id: "food", label: "用餐", subs: FOOD_TYPES }
  ];
  const ACT_LABEL = { sight: "散步", shop: "購物", food: "用餐" };
  const ACT_ID = { "散步": "sight", "購物": "shop", "用餐": "food" };
  const TRAITS = ["神社", "寺院", "古蹟", "自然", "公園", "美術館", "博物館", "地標", "活動", "百貨", "商店街", "工藝", "伴手禮", "雜貨", "服飾", "古董"];
  const ENV = [{ id: "in", label: "室內" }, { id: "out", label: "戶外" }];
  const MAIN = ["景點", "餐廳"];

  function splitCategory(category) {
    const [main, ...rest] = (category || "").split("／");
    return { main: main.trim(), sub: rest.join("／").trim() };
  }
  const cleanName = item => ((item.name || "") + " " + (item.name_clean || "")).replace(/（[^）]*）|\([^)]*\)/g, "");
  // 舊格式（風景／購物／餐廳＋細類）的對應
  const LEGACY_FOOD = { "拉麵": "拉麵", "咖啡": "咖啡", "茶飲": "茶飲", "甜點": "甜點", "小吃": "小吃" };
  const LEGACY_TRAIT = { "自然公園": "自然", "季節活動": "活動", "百貨商場": "百貨", "工藝器物": "工藝", "生活雜貨": "雜貨", "伴手禮": "伴手禮", "古董二手": "古董", "選物服飾": "服飾" };
  const isFoodCat = c => deriveIsFood(c);
  function groupKind(item) { return isFoodCat(item.category) ? "food" : "spot"; }
  // 餐廳的業態；舊資料的「正餐」等對不上的回傳 ""（畫面顯示「未分業態」）
  function foodType(item) {
    if (groupKind(item) !== "food") return "";
    const { sub } = splitCategory(item.category);
    return FOOD_TYPES.includes(sub) ? sub : (LEGACY_FOOD[sub] || "");
  }
  // 景點的行動（id 陣列）；餐廳＝["food"]
  function actsOf(item) {
    if (groupKind(item) === "food") return ["food"];
    if (Array.isArray(item.acts) && item.acts.length) {
      const ids = item.acts.map(a => ACT_ID[a]).filter(id => id && id !== "food");
      if (ids.length) return GROUPS.map(g => g.id).filter(id => ids.includes(id));
    }
    return /^購物/.test(item.category || "") ? ["shop"] : ["sight"];
  }
  // 景點的性質（不含室內／戶外）
  function traitsOf(item) {
    if (Array.isArray(item.traits) && item.traits.some(t => TRAITS.includes(t))) return TRAITS.filter(t => item.traits.includes(t));
    if (groupKind(item) === "food") return [];
    const { sub } = splitCategory(item.category);
    if (LEGACY_TRAIT[sub]) return [LEGACY_TRAIT[sub]];
    const n = cleanName(item);
    if (sub === "神社寺院") return [/寺|院|堂/.test(n) && !/神社|宮|大社/.test(n) ? "寺院" : "神社"];
    if (sub === "街道地標") return [/美術館|アート|ギャラリー/i.test(n) ? "美術館" : /博物館|記念館|資料館|文学館|ミュージアム|museum/i.test(n) ? "博物館" : "地標"];
    return [];
  }
  /* 室內／戶外：traits 裡寫了就照寫的（可以兩個都寫）；沒寫就自動判斷：
     餐廳、購物、美術館、博物館、百貨＝室內；其他景點＝戶外 */
  const INDOOR_TRAITS = ["美術館", "博物館", "百貨", "工藝", "伴手禮", "雜貨", "服飾", "古董"];
  function envOf(item) {
    const set = ENV.filter(e => (item.traits || []).includes(e.label)).map(e => e.id);
    if (set.length) return { ids: set, auto: false };
    if (groupKind(item) === "food" || actsOf(item).includes("shop") || traitsOf(item).some(t => INDOOR_TRAITS.includes(t))) return { ids: ["in"], auto: true };
    return { ids: ["out"], auto: true };
  }
  const envIds = item => envOf(item).ids;
  // 主要的行動（清單分組、卡片顏色、排序）
  function groupOf(item) { return actsOf(item)[0]; }
  // 卡片上的短類型文字：餐廳＝業態；景點＝前兩個性質
  function subOf(item) {
    if (groupKind(item) === "food") return foodType(item) || "餐廳";
    return traitsOf(item).slice(0, 2).join("・") || ACT_LABEL[groupOf(item)];
  }
  // 依類型集中排序用：散步→購物→用餐；餐廳再依業態、景點再依第一個性質
  function typeRank(item) {
    const gi = GROUPS.findIndex(x => x.id === groupOf(item));
    const si = groupKind(item) === "food" ? FOOD_TYPES.indexOf(foodType(item)) : TRAITS.indexOf(traitsOf(item)[0]);
    return gi * 100 + (si < 0 ? 99 : si);
  }

  /* 圖示（js/icons.js 的名稱）：餐廳依業態；景點依第一個有圖示的性質，地標再依名稱細分（2026-12-05 UI 評估 #21） */
  const FOOD_ICON = { "拉麵": "ramen", "和食": "meal", "燒肉": "grill", "居酒屋": "lantern", "西餐": "cutlery", "中華": "dumpling", "異國": "globe", "咖啡": "coffee", "茶飲": "tea", "甜點": "dango", "小吃": "onigiri" };
  const TRAIT_ICON = { "神社": "shrine", "寺院": "shrine", "古蹟": "castle", "自然": "park", "公園": "park", "美術館": "art", "博物館": "museum", "活動": "festival",
    "百貨": "store", "商店街": "bag", "工藝": "craft", "伴手禮": "gift", "雜貨": "bag", "服飾": "shirt", "古董": "book" };
  const LANDMARK_ICON = [[/橋/, "bridge"], [/大学|大學|university/i, "school"], [/城/, "castle"], [/川舟|舟|遊覧船|クルーズ/, "boat"], [/丘|展望/, "view"]];
  function iconKey(item) {
    if (groupKind(item) === "food") return FOOD_ICON[foodType(item)] || "meal";
    const tr = traitsOf(item);
    if (!tr.length || tr[0] === "地標") {
      const n = cleanName(item);
      for (const [re, icon] of LANDMARK_ICON) if (re.test(n)) return icon;
      if (tr[0] === "地標") return "lantern";
    }
    for (const t of tr) if (TRAIT_ICON[t]) return TRAIT_ICON[t];
    return groupOf(item) === "shop" ? "bag" : "pin";
  }
  // 大類的圖示名稱（快篩、清單分組標題）
  const GROUP_KEY = { sight: "park", shop: "bag", food: "ramen" };
  // 目的是抹茶的地點（目標裡有「抹茶」，使用者 2026-10-31 決定）：地圖上用抹茶色的大圖示
  function isMatcha(item) { return goalList(item).some(g => g.name === "抹茶"); }
  function isGinkgo(item) { return (item.tags || []).some(t => String(t).startsWith("銀杏")); }

  /* 地區分三層（使用者 2026-10-15 決定）：「都道府縣／區市／車站」，例如「東京都／台東区／浅草」。
     步行超過 30 分鐘的車站寫「無臨近車站」。舊格式（單一區域名）整串當成車站，放在「其他」底下。 */
  const NO_STATION = "無臨近車站";
  function splitRegion(region) {
    const parts = (region || "").split("／").map(s => s.trim());
    if (parts.length >= 3) return { pref: parts[0], muni: parts[1], station: parts.slice(2).join("／") };
    const base = (region || "").replace(/（.*?）|\(.*?\)/g, "").trim() || "未分類";
    return { pref: "其他", muni: "其他", station: base };
  }
  // 篩選用的鍵：用完整路徑，避免不同縣市有同名的區或車站
  function regionKeys(item) {
    const r = splitRegion(item.region);
    return { pref: r.pref, muni: r.pref + "／" + r.muni, station: r.pref + "／" + r.muni + "／" + r.station, r };
  }
  // 卡片上顯示的短名稱：車站；沒有臨近車站時顯示區市
  function regionLabel(item) {
    const r = splitRegion(item.region);
    return r.station === NO_STATION ? r.muni + "・" + NO_STATION : r.station;
  }

  function verifyLevel(v) {
    if (!v) return "none";
    if (v.includes("✅")) return "ok";
    if (v.includes("🟡")) return "partial";
    return "warn";
  }

  /* ---------- 當天公休判斷 ----------
     公休欄位是自由文字，常有多來源並陳。原則：寧可不判斷，也不要誤判。
     回傳 { level: "closed" | "maybe" | "open" | "gone" | "unknown", text } */
  const WD = "日一二三四五六";
  const WD_JA = "日月火水木金土";
  // 整筆都不確定（2026-12-03 起含 🟡）：來源互相衝突時，寫到的週幾都只算「可能公休」
  const UNSURE_ALL = /🟡|並陳|衝突|不一致|兩者/;
  // 只讓「那一句」不確定（以括號外的分號分句）：例「週二（GM）；冬季可能另有休館日」週二仍是公休
  const UNSURE = /設施|推論|可能|若|待確認|未證實|要問|時段/;

  function weekdaysIn(text) {
    const set = new Set();
    // 週二～週五 這類範圍
    text.replace(/週([一二三四五六日])\s*[～~至\-–]\s*週?([一二三四五六日])/g, (m, a, b) => {
      let i = WD.indexOf(a); const j = WD.indexOf(b);
      for (let k = 0; k < 7; k++) { set.add(i); if (i === j) break; i = (i + 1) % 7; }
      return "";
    });
    // 週二、週三／週一四日／每週一
    const re = /週((?:[一二三四五六日](?:\s*[、,，與和及]\s*(?:週)?)?)+)/g;
    let m;
    while ((m = re.exec(text))) for (const ch of m[1]) { const i = WD.indexOf(ch); if (i >= 0) set.add(i); }
    // 日文：月曜・火曜
    const reJa = /([日月火水木金土])曜/g;
    while ((m = reJa.exec(text))) set.add(WD_JA.indexOf(m[1]));
    return set;
  }

  // 用分號分句；括號裡的分號不切（括號是前面那句的補充說明，例「週二（官方文章；假日可能調整）」）
  function splitClauses(text) {
    const out = []; let cur = "", depth = 0;
    for (const ch of text) {
      if ("（(".includes(ch)) depth++;
      if ("）)".includes(ch)) depth = Math.max(0, depth - 1);
      if (!depth && "；;".includes(ch)) { out.push(cur); cur = ""; } else cur += ch;
    }
    out.push(cur);
    return out;
  }

  function closedOn(item, date) {
    const closed = (item.closed || "").trim();
    const hours = item.hours || "";
    const y = date.getFullYear(), mo = date.getMonth() + 1, d = date.getDate(), wd = date.getDay();

    if (/閉業|歇業|停業|已關店/.test(closed + hours) && !/可能已停業.*活躍|並存/.test(item.notes || "")) {
      return { level: "gone", text: "可能已歇業" };
    }

    // 活動期間：hours 裡有完整日期範圍（含年份）時，判斷這天在不在期間內
    const range = /(\d{4})\/(\d{1,2})\/(\d{1,2})[^\d\/]{0,6}?[–\-～~]\s*(?:(\d{4})\/)?(\d{1,2})\/(\d{1,2})/.exec(hours);
    if (range) {
      const start = new Date(+range[1], +range[2] - 1, +range[3]);
      const end = new Date(+(range[4] || range[1]), +range[5] - 1, +range[6]);
      const day = new Date(y, mo - 1, d);
      if (day < start || day > end) {
        return { level: /活動/.test(item.category || "") || (item.traits || []).includes("活動") ? "closed" : "maybe", text: "不在活動期間" };
      }
    }

    if (!closed || /^(未記錄|—|-|不適用|GM 未標公休)$/.test(closed)) return { level: "unknown", text: "" };

    // 明確寫出的日期：「11/18 休」「11/16（一）休園」「為 11/18」
    const dateRe = /(\d{1,2})\/(\d{1,2})(?:（[一二三四五六日]）)?\s*(休|定休|公休|休園|休館|都不開)|為\s*(\d{1,2})\/(\d{1,2})/g;
    let m;
    while ((m = dateRe.exec(closed))) {
      const mm = +(m[1] || m[4]), dd = +(m[2] || m[5]);
      if (mm === mo && dd === d) return { level: "closed", text: "公休" };
    }

    // 只適用特定月份的規則先拿掉（例如「1月第3個週一～週五」「每年2月第3個週三」）
    let t = closed.replace(/(?:每年)?\d{1,2}月第\s*\d\s*個?\s*週[一二三四五六日](?:\s*[～~]\s*週[一二三四五六日])?[^；;。]*/g, "")
      // 講「有開」的句子不是公休：「晚上只開週四–週日」「週二–週日都有開」（2026-12-25 昼の星 3/7 誤標公休）
      .replace(/只開\s*週[一二三四五六日](?:\s*[～~至\-–、,，與和及]\s*週?[一二三四五六日])*/g, "")
      .replace(/週[一二三四五六日](?:\s*[～~至\-–、,，與和及]\s*週?[一二三四五六日])*\s*都?有開/g, "")
      // 「週一是國定假日時照常營業」這類假日例外，不是公休日
      .replace(/週[一二三四五六日](?:是|為|逢|遇)?(?:國定)?(?:假日|祝日)[^；;。]*/g, "");

    // 逐句判斷（括號外的分號分句）：沒有不確定字眼的句子寫到這天＝公休；只有不確定的句子寫到＝可能公休
    const allUnsure = UNSURE_ALL.test(closed);
    let sure = false, maybe = false, ruled = false;
    for (const part of splitClauses(t)) {
      // 每月第 N 個週X
      const nthRe = /每月第\s*(\d)\s*個?\s*週([一二三四五六日])/g;
      let hit = false, any = false;
      while ((m = nthRe.exec(part))) {
        any = true;
        if (WD.indexOf(m[2]) === wd && Math.ceil(d / 7) === +m[1]) hit = true;
      }
      const wds = weekdaysIn(part.replace(nthRe, ""));
      if (wds.size) any = true;
      if (wds.has(wd)) hit = true;
      const unsure = allUnsure || UNSURE.test(part);
      if (any && !unsure) ruled = true;
      if (!hit) continue;
      if (unsure) maybe = true; else sure = true;
    }
    if (sure) return { level: "closed", text: "公休" };
    if (maybe) return { level: "maybe", text: "可能公休" };

    // 「無」「無（GM 每天開）」都算沒有公休（2026-12-03 起括號補充也認得）
    if (/無公休|年中無休|無休|定休日なし|無休園日/.test(t) || /^無(?:$|\s*[（(])/.test(closed)) return { level: "open", text: "" };
    // 有明確的每週／每月公休規則、這天不在裡面＝有開（2026-12-03 起；以前算 unknown，畫面上和有開一樣）
    if (ruled) return { level: "open", text: "" };
    return { level: "unknown", text: "" };
  }

  function sameDay(a, b) {
    return a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  }
  function dateLabel(date) {
    return (date.getMonth() + 1) + "/" + date.getDate() + "（" + WD[date.getDay()] + "）";
  }

  /* 兩點距離（公尺）：只用在「我的位置」附近排序，不做路線計算 */
  function distanceM(a, b) {
    const R = 6371000, toR = x => x * Math.PI / 180;
    const dLat = toR(b[0] - a[0]), dLng = toR(b[1] - a[1]);
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a[0])) * Math.cos(toR(b[0])) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
  }
  function fmtDistance(m) { return m < 1000 ? Math.round(m / 10) * 10 + " m" : (m / 1000).toFixed(1) + " km"; }

  function newId() {
    const d = new Date();
    const ymd = d.getFullYear() + String(d.getMonth() + 1).padStart(2, "0") + String(d.getDate()).padStart(2, "0");
    return "poi_" + ymd + "_" + Math.random().toString(36).slice(2, 8).padEnd(6, "0");
  }
  function mapsUrl(item) {
    const q = [item.name_clean || item.name, item.address].filter(Boolean).join(" ");
    return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
  }
  // 導航：開 Google Maps 路線規劃，起點是手機目前位置；有座標就用座標（最準），沒有就用名稱＋地址
  function navUrl(item) {
    const dest = Array.isArray(item.coord) ? item.coord.join(",") : [item.name_clean || item.name, item.address].filter(Boolean).join(" ");
    return "https://www.google.com/maps/dir/?api=1&destination=" + encodeURIComponent(dest);
  }

  /* 交通時間粗估（分鐘），只用直線距離，給提醒「建議幾點出發」用；實際以 Google Maps 為準。
     1.5 km 內當步行（繞路係數 1.3、每分鐘 75 m）；更遠當電車（固定 12 分走到車站＋候車，之後每公里約 2.4 分）。
     東京市區實測：中目黒→代々木公園直線 3.1 km 估 19 分，Google Maps 電車 16 分。 */
  function travelMinutes(from, to) {
    if (!from || !to) return null;
    const d = distanceM(from, to);
    if (d <= 1500) return Math.max(1, Math.ceil(d * 1.3 / 75));
    return Math.round(12 + d / 1000 * 2.4);
  }

  /* 「推薦」分頁的「想做什麼」選項 → 對應清單裡的類型（有目標的地點不用選，在附近就自動列出） */
  /* 卡片上的 ⚠️（2026-12-03 使用者決定）：只在重大影響時顯示——必須訂位、店休需另外確認、排隊時間極長。
     其他注意事項只在詳情頁看。回傳要顯示的短標籤 */
  const MAJOR_CAUTIONS = [
    { label: "要訂位", re: /要預約|需預約|須預約|必須預約|預約制|完全予約|予約(?:必須|制|のみ)|要訂位|需訂位|須訂位|必須訂位|要先訂|要先.{0,15}預約/, alsoHighlights: true },
    /* 2026-12-03 使用者決定：建議預約也算注意事項（已標「要訂位」的不重複標） */
    { label: "建議訂位", re: /(?:最好|建議|推薦|盡量)先?(?:電話|上網)?(?:訂位|預約)|先訂.{0,2}(?:比較|較)?好|客滿|(?:常常|容易|很快)賣完|予約(?:がおすすめ|推奨|した方が)/, alsoHighlights: true, unless: "要訂位" },
    { label: "店休要確認", re: /臨時休|公休.{0,15}(?:不一致|不同)|店休.{0,10}(?:確認|要問)|要問店家|營業(?:時間|日)?未確認|出發前(?:看|確認|查)(?:官網|IG|Instagram)/ },
    { label: "排隊久", re: /排隊|大排長龍|候位|行列|待ち時間/ }
  ];
  function majorCautions(item) {
    const t = item.cautions || "";
    const all = t + "\n" + (item.highlights || "");
    const out = [];
    for (const c of MAJOR_CAUTIONS) {
      if (c.unless && out.includes(c.unless)) continue;
      if (c.re.test(c.alsoHighlights ? all : t)) out.push(c.label);
    }
    return out;
  }

  /* 搜尋同義詞（2026-12-03 測試 C6）：查詢裡出現其中一個寫法，就連同其他寫法一起找 */
  const SYNONYMS = [
    ["御守", "お守り", "お守", "おまもり", "omamori"], ["御朱印", "ごしゅいん", "朱印", "goshuin"],
    ["拉麵", "拉面", "ラーメン", "らーめん"], ["咖啡", "コーヒー", "珈琲", "カフェ", "cafe"],
    ["烏龍麵", "うどん", "烏冬"], ["關東煮", "おでん"], ["燒肉", "焼肉", "やきにく"],
    ["爐端燒", "炉端焼", "炉ばた焼", "ろばた"], ["麵包", "パン"], ["伴手禮", "お土産", "おみやげ", "土産"],
    ["溫泉", "温泉", "おんせん"], ["錢湯", "銭湯"], ["甜點", "スイーツ"], ["可樂餅", "コロッケ"], ["抹茶", "まっちゃ"],
    ["中華", "中華料理", "中国料理"], ["紅茶", "ティー", "tea"]
  ].map(g => g.map(norm));
  function searchVariants(q) {
    const out = new Set([q]);
    for (const g of SYNONYMS) for (const v of g) if (q.includes(v)) g.forEach(w => out.add(q.replace(v, w)));
    return [...out];
  }

  /* 現在有沒有開（2026-12-05 UI 評估 #9）：只用營業時間欄位裡的「HH:MM–HH:MM」粗估。
     寫法不確定（依星期不同、來源不一致、沒有時間）就回傳 null，畫面上不顯示，避免誤判。
     回傳 { level: "open" | "later" | "closed", text } */
  function openStatus(item, now) {
    const all = String(item.hours || "");
    if (!all || /來源不一致|不判定/.test(all)) return null;
    // 只看第一段（分號前、括號外），去掉「Google Maps：」「每天」「週一–週六」這類開頭；
    // 哪幾天公休由公休判斷處理，這裡只管時間。
    // 不同星期有不同時間（例：「日–四 17:00–23:00；五 17:00–0:00」）就不判斷；剩下的還有星期、季節等條件也不判斷
    const segs = all.replace(/[（(][^）)]*[）)]/g, " ").split(/[；;]/).map(s => s.trim()).filter(s => /\d{1,2}:\d{2}/.test(s));
    if (!segs.length) return null;
    const SRC = /^[^：:\d]{1,24}[：:]\s*/;
    const DAYS = /^(?:每天|週?[一二三四五六日](?:\s*[・、～~〜–\-]\s*週?[一二三四五六日])*)\s*(?=\d)/;
    const dayed = segs.filter(s => { const t = s.replace(SRC, ""); return DAYS.test(t) && !/^每天/.test(t); });
    if (dayed.length && segs.length > 1) return null;
    const h = segs[0].replace(SRC, "").replace(DAYS, "");
    if (/週|曜|平日|土日|假日|祝|季節|月[～~\-–]|夕暮|日落|售完|賣完|不定/.test(h)) return null;
    const re = /(\d{1,2}):(\d{2})\s*[–\-～~〜]\s*(\d{1,2}):(\d{2})/g;
    const spans = []; let m;
    while ((m = re.exec(h))) {
      const a = +m[1] * 60 + +m[2]; let b = +m[3] * 60 + +m[4];
      if (b <= a) b += 24 * 60;   // 跨午夜，例：18:00–02:00
      spans.push([a, b]);
    }
    if (!spans.length) return null;
    spans.sort((x, y) => x[0] - y[0]);
    const t = now.getHours() * 60 + now.getMinutes();
    const hm = v => String(Math.floor(v / 60) % 24).padStart(2, "0") + ":" + String(v % 60).padStart(2, "0");
    for (const [a, b] of spans) {
      if (t >= a && t < b) return { level: "open", text: b - t <= 30 ? `${hm(b)} 關門` : "營業中" };
      if (t + 24 * 60 >= a && t + 24 * 60 < b) return { level: "open", text: "營業中" };   // 跨午夜的後半段
    }
    const next = spans.find(([a]) => a > t);
    return next ? { level: "later", text: `${hm(next[0])} 開` } : { level: "closed", text: "今天已打烊" };
  }

  // 推薦的「想做什麼」只放行動（2026-12-07）；室內／戶外是另外一排，可以疊在任何一個行動上（例：散步＋室內＝美術館）
  const SUGGEST = [
    { id: "walk", label: "散步", test: it => actsOf(it).includes("sight") },
    { id: "shop", label: "購物", test: it => actsOf(it).includes("shop") },
    { id: "meal", label: "用餐", test: it => groupKind(it) === "food" && !LIGHT_FOOD.includes(foodType(it)) },
    { id: "snack", label: "點心", test: it => groupKind(it) === "food" && [...LIGHT_FOOD, "小吃"].includes(foodType(it)) },
    { id: "hot", label: "社群熱推", test: hasHot }
  ];

  window.Logic = {
    esc, norm, deriveIsFood, gmTierOf, tabelogTierOf, comboScore, goalList, openGoals, isHotGoal, hasHot, GOAL_KINDS, goalKind, isExpectHigh, repeatScore, mentionCount, HOT_GOAL,
    GROUPS, FOOD_TYPES, TRAITS, ACT_LABEL, MAIN, splitCategory, groupKind, foodType, actsOf, traitsOf, groupOf, subOf, typeRank, iconKey, GROUP_KEY, isGinkgo, isMatcha, verifyLevel, ENV, envOf, envIds,
    regionKeys, regionLabel,
    closedOn, sameDay, dateLabel, distanceM, fmtDistance, newId, mapsUrl, navUrl, travelMinutes, SUGGEST,
    majorCautions, searchVariants, openStatus
  };
})();
