/* 手繪線條風 SVG 圖示（2026-12-07 美術改版，取代卡片、地圖、分頁上的 emoji）
   規則：24×24、線寬 2、圓端點、stroke="currentColor"（顏色跟著文字走，深淺色自動換）。cls 傳 "fill" 會填滿（例：實心星星）。
   公休、咖啡、拉麵、伴手禮取自 ChatGPT 美術諮詢（AI測試包/美術回報_ChatGPT_2026-12-07/icons），線寬改成 2；
   其他由 Claude 依同一規則畫。一個意思只用一個圖示。
   風格統一（2027-01-02 使用者規則）：App 畫面不放系統 emoji，要新圖示就照這個規則在這裡加。 */
(function () {
  "use strict";
  const P = {
    // 類型（風景）
    shrine: '<path d="M3 6.5Q12 4.3 21 6.5"/><path d="M5 10h14M7 6v15M17 6v15M12 6.2V10"/>',
    park: '<path d="M12 16c-3.9 0-6.5-2.4-6.5-5.6S8.2 3 12 3s6.5 4.2 6.5 7.4S15.9 16 12 16z"/><path d="M12 21v-8.5M9.6 12.6 12 14.4M7.5 21h9"/>',
    lantern: '<path d="M12 2v2M9 4h6M9 20h6M12 20v2"/><path d="M9 4.5C6.2 6.5 5.5 9 5.5 12s.7 5.5 3.5 7.5h6c2.8-2 3.5-4.5 3.5-7.5S17.8 6.5 15 4.5z"/><path d="M6 9h12M6 15h12"/>',
    festival: '<circle cx="12" cy="12" r="2"/><path d="M12 2.5v4M12 17.5v4M2.5 12h4M17.5 12h4M5.3 5.3l2.8 2.8M15.9 15.9l2.8 2.8M5.3 18.7l2.8-2.8M15.9 8.1l2.8-2.8"/>',
    art: '<rect x="3" y="4" width="18" height="16" rx="1.5"/><path d="m3 17 5-5 4 4 3-3 6 6"/><circle cx="15.5" cy="8.5" r="1.5"/>',
    museum: '<path d="M3 9 12 3.5 21 9M4 9h16M6.5 9v8.5M10.2 9v8.5M13.8 9v8.5M17.5 9v8.5M4 17.5h16M3 20.5h18"/>',
    bridge: '<path d="M2 8h20M3 8v10h3a6 6 0 0 1 12 0h3V8"/><path d="M8 8v4M12 8v3M16 8v4"/>',
    school: '<path d="M2 9 12 4l10 5-10 5z"/><path d="M6 11v5c3 2.5 9 2.5 12 0v-5M21 9.5v6"/>',
    castle: '<path d="M5 21v-6h14v6M3 15l3-3h12l3 3M7 12V9h10v3M5.5 9 8 6h8l2.5 3M10 6V3.5h4V6M10 21v-3h4v3"/>',
    boat: '<path d="M3 14h18l-2.5 5.5h-13z"/><path d="M11 14V3l7 8h-7"/>',
    view: '<path d="m2 20 7-11 4 6 3-4 6 9z"/><path d="m7.4 11.6 1.6 1.6 1.6-1.6"/>',
    // 類型（購物）
    store: '<rect x="4" y="3" width="16" height="18" rx="1.5"/><path d="M8 7h2M14 7h2M8 11h2M14 11h2M10 21v-5h4v5"/>',
    craft: '<path d="M9 3h6M10 3v3c-3 1.2-5 4-5 7.5A6.5 6.5 0 0 0 11.5 20h1a6.5 6.5 0 0 0 6.5-6.5C19 10 17 7.2 14 6V3"/><path d="M6 13h12"/>',
    bag: '<path d="M5 8h14l-1 13H6z"/><path d="M9 10V6a3 3 0 0 1 6 0v4"/>',
    gift: '<path d="M3 10h18v11H3zM2 7h20v3H2zM12 7v14"/><path d="M12 7H7.5a2.5 2.5 0 1 1 2.2-3.7L12 7Zm0 0h4.5a2.5 2.5 0 1 0-2.2-3.7L12 7Z"/>',
    book: '<path d="M5 4.5A1.5 1.5 0 0 1 6.5 3H19v14H6.5A1.5 1.5 0 0 0 5 18.5zM5 18.5A1.5 1.5 0 0 0 6.5 20H19M9 7h6"/>',
    shirt: '<path d="M8.5 3 4 5.5 2.5 10l3 1.2L7 9.5V21h10V9.5l1.5 1.7 3-1.2L20 5.5 15.5 3a3.5 3.5 0 0 1-7 0z"/>',
    // 類型（餐廳）
    ramen: '<path d="M4 12h16l-1.5 7h-13z"/><path d="M3 12c1.2 1 2.4 1 3.6 0s2.4-1 3.6 0 2.4 1 3.6 0 2.4-1 3.6 0 2.4 1 3.6 0"/><path d="m15 4 5 6M18 3l3 4M8 8c1-1 1-2 0-3"/>',
    meal: '<path d="M3 17h18M5 17a7 7 0 0 1 14 0M12 10V8M10 8h4M4 20h16"/>',
    onigiri: '<path d="M12 3.5c-1.6 0-2.6 1.1-3.4 2.4l-4.3 7.6C3.2 15.6 4.4 20 7.5 20h9c3.1 0 4.3-4.4 3.2-6.5l-4.3-7.6C14.6 4.6 13.6 3.5 12 3.5z"/><path d="M8.5 20v-5h7v5"/>',
    // 2026-12-07 分類改版：燒肉（網子上的肉＋火）、西餐（刀叉）
    grill: '<path d="M3 10h18M5 10l1.5 8h11L19 10"/><path d="M8 14h8"/><path d="M9 7c-1-1 0-2 0-3M12 7c-1-1 0-2 0-3M15 7c-1-1 0-2 0-3"/>',
    cutlery: '<path d="M7 3v6a2 2 0 0 0 2 2h0a2 2 0 0 0 2-2V3M9 11v10M9 3v5"/><path d="M17 21V3c-2 1-3 3.5-3 7v3h3"/>',
    // 中華（餃子）、異國（地球）：2026-12-07 加
    dumpling: '<path d="M3 14c0-4 4-7 9-7s9 3 9 7c0 1.7-1.3 3-3 3H6c-1.7 0-3-1.3-3-3z"/><path d="M7 8.5 8 11M10.5 7.2l.5 3M13.5 7.2l-.5 3M17 8.5 16 11"/>',
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>',
    coffee: '<path d="M5 9h12v7a4 4 0 0 1-4 4H9a4 4 0 0 1-4-4z"/><path d="M17 11h1.5a2.5 2.5 0 0 1 0 5H17M8 6c1-1 1-2 0-3m4 3c1-1 1-2 0-3M4 22h15"/>',
    tea: '<path d="M6 8h12l-1.5 11.2a2 2 0 0 1-2 1.8h-5a2 2 0 0 1-2-1.8z"/><path d="M7 14h10M10 5c.8-.7.8-1.3 0-2M14 5c.8-.7.8-1.3 0-2"/>',
    dango: '<circle cx="8" cy="16" r="2.8"/><circle cx="12" cy="12" r="2.8"/><circle cx="16" cy="8" r="2.8"/><path d="M3.5 20.5 6 18M18 6l2.5-2.5"/>',
    pin: '<path d="M12 21s-6.5-6.2-6.5-11a6.5 6.5 0 0 1 13 0c0 4.8-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    // 狀態
    closed: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 9h18M9 13l6 5m0-5-6 5"/>',
    phone: '<path d="M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a2 2 0 0 1-2 2A16 16 0 0 1 3 6a2 2 0 0 1 2-2"/>',
    people: '<circle cx="9" cy="8" r="3"/><path d="M3 20a6 6 0 0 1 12 0M16 5.5a3 3 0 0 1 0 5.5M18 14a6 6 0 0 1 3 6"/>',
    question: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/>',
    hot: '<path d="M12 21.5c-3.9 0-6.5-2.6-6.5-6.2 0-3.4 2.3-5.3 3.8-7.6.4 1.7 1.3 2.8 2.5 3.3C12 7.5 13 4.8 15.5 2.5c.1 3.6 3 5.8 3 11 0 4.6-2.7 8-6.5 8z"/><path d="M12 21.5c-1.6 0-2.7-1.1-2.7-2.7 0-1.8 1.4-2.6 2.2-4 .9 1.3 3.2 2.2 3.2 4 0 1.6-1.1 2.7-2.7 2.7z"/>',
    // 操作、標示
    nav: '<path d="M3.5 10.5 20.5 3.5l-7 17-2.2-7.8z"/>',
    target: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.2"/>',
    star: '<path d="m12 3 2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.4l-5.3 2.9 1.1-5.9-4.4-4.1 6-.8z"/>',
    filter: '<path d="M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1"/><circle cx="15" cy="6" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="17" cy="18" r="2"/>',
    // 2026-12-07 第二批：關閉、編輯、提醒、封存、同步、勾選、驗證等級等
    home: '<path d="M3 11 12 4l9 7M5.5 9.5V20h13V9.5M10 20v-5h4v5"/>',
    station: '<rect x="5" y="3" width="14" height="14" rx="3"/><path d="M5 10h14M8.5 13.5h.01M15.5 13.5h.01M8 17l-2.5 4M16 17l2.5 4"/>',
    close: '<path d="M6 6l12 12M18 6 6 18"/>',
    camera: '<path d="M4 8h3.5L9 5.5h6L16.5 8H20a1 1 0 0 1 1 1v9.5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.6"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
    "pin-top": '<path d="M9 3h6M10 3v6l-4 4h12l-4-4V3M12 13v8"/>',
    external: '<path d="M14 4h6v6M20 4l-9 9"/><path d="M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1"/><path d="M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    bell: '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0"/>',
    "bell-off": '<path d="M6 16v-5a6 6 0 0 1 12 0v5l1.5 2h-15z"/><path d="M10 20.5a2 2 0 0 0 4 0M3 3l18 18"/>',
    alarm: '<circle cx="12" cy="13" r="7.5"/><path d="M12 9v4l2.5 2M4 4.5l2.5-2M20 4.5l-2.5-2"/>',
    next: '<path d="M5 5l9 7-9 7z"/><path d="M18 5v14"/>',
    warning: '<path d="M12 3.5 2.5 20h19z"/><path d="M12 10v4.5M12 17.5v.01"/>',
    note: '<path d="M5 3h10l4 4v14H5z"/><path d="M15 3v4h4M8 12h8M8 16h6"/>',
    search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
    archive: '<rect x="3" y="4" width="18" height="4.5" rx="1"/><path d="M5 8.5V19a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1V8.5M10 12.5h4"/>',
    unarchive: '<path d="M9 14 4 9l5-5"/><path d="M4 9h10a6 6 0 0 1 0 12h-3"/>',
    suitcase: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4.5h6V7M8 7v13M16 7v13"/>',
    download: '<path d="M12 3v12M7 10l5 5 5-5M4 20h16"/>',
    upload: '<path d="M12 15V3M7 8l5-5 5 5M4 20h16"/>',
    sync: '<path d="M20 11a8 8 0 0 0-14.3-4.5L4 8.5M4 4v4.5h4.5"/><path d="M4 13a8 8 0 0 0 14.3 4.5l1.7-2M20 20v-4.5h-4.5"/>',
    device: '<rect x="7" y="2.5" width="10" height="19" rx="2.5"/><path d="M11 18.5h2"/>',
    lock: '<rect x="5" y="10.5" width="14" height="10" rx="2"/><path d="M8 10.5v-3a4 4 0 0 1 8 0v3M12 14.5V17"/>',
    cloud: '<path d="M7 19a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.5A3.8 3.8 0 0 1 17.5 19z"/>',
    "cloud-off": '<path d="M7 19a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.4 1.5A3.8 3.8 0 0 1 17.5 19z"/><path d="M3 3l18 18"/>',
    check: '<path d="m4.5 12.5 5 5 10-11"/>',
    box: '<rect x="4" y="4" width="16" height="16" rx="3"/>',
    "box-check": '<rect x="4" y="4" width="16" height="16" rx="3"/><path d="m8 12 3 3 5-6"/>',
    verified: '<circle cx="12" cy="12" r="9"/><path d="m8 12.5 3 3 5-6"/>',
    partial: '<circle cx="12" cy="12" r="9"/><path d="M12 3a9 9 0 0 1 0 18z" fill="currentColor"/>',
    unverified: '<circle cx="12" cy="12" r="9"/><path d="M12 7.5V13M12 16.5v.01"/>',
    info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5.5M12 7.5v.01"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3.2 2"/>',
    // 2027-01-02：飛機、巴士、雨傘、旗子（核心行程）、定位、分享（iPhone）
    plane: '<path d="M12 2.5c1 0 1.6 1 1.6 2.4V9l7 4.6v1.9l-7-2.1v3.9l2.4 1.9v1.6L12 19.7l-4 1.1v-1.6l2.4-1.9v-3.9l-7 2.1v-1.9l7-4.6V4.9C10.4 3.5 11 2.5 12 2.5z"/>',
    bus: '<rect x="4" y="4" width="16" height="14" rx="2.5"/><path d="M4 11.5h16M12 4v7.5M7.5 18v2.5M16.5 18v2.5M7.5 14.8h.01M16.5 14.8h.01"/>',
    umbrella: '<path d="M3 12.5a9 9 0 0 1 18 0c-1.5-1.5-3-1.5-4.5 0-1.5-1.5-3-1.5-4.5 0-1.5-1.5-3-1.5-4.5 0-1.5-1.5-3-1.5-4.5 0z"/><path d="M12 3.5V2M12 12.5v6.7a2.1 2.1 0 0 1-4.2 0"/>',
    flag: '<path d="M6 21.5V3.5M6 4.5c3-1.7 5.3 1.6 8.8.7 1.1-.3 2.2-.7 3.2-1.3v8.8c-1 .6-2.1 1-3.2 1.3-3.5.9-5.8-2.4-8.8-.7"/>',
    locate: '<circle cx="12" cy="12" r="6.5"/><circle cx="12" cy="12" r="1.3" fill="currentColor"/><path d="M12 2.5v3M12 18.5v3M2.5 12h3M18.5 12h3"/>',
    share: '<path d="M12 15V3M8.5 6.3 12 2.8l3.5 3.5"/><path d="M8.5 10H5.5v11h13V10h-3"/>',
    // 下方分頁
    map: '<path d="M3 6.5 9 4l6 2.5L21 4v13.5L15 20l-6-2.5L3 20z"/><path d="M9 4v13.5M15 6.5V20"/>',
    list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1.3"/><circle cx="4.5" cy="12" r="1.3"/><circle cx="4.5" cy="18" r="1.3"/>',
    calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 9h18M7.5 13h2M11 13h2M14.5 13h2M7.5 16.5h2M11 16.5h2"/>',
    sparkle: '<path d="M12 3c.6 4.2 2.8 6.4 7 7-4.2.6-6.4 2.8-7 7-.6-4.2-2.8-6.4-7-7 4.2-.6 6.4-2.8 7-7z"/><path d="M19 15.5c.3 1.7 1.1 2.5 2.5 2.8-1.4.3-2.2 1.1-2.5 2.7-.3-1.6-1.1-2.4-2.5-2.7 1.4-.3 2.2-1.1 2.5-2.8z"/>',
    toolbox: '<rect x="3" y="8" width="18" height="12" rx="2"/><path d="M9 8V5.5A1.5 1.5 0 0 1 10.5 4h3A1.5 1.5 0 0 1 15 5.5V8M3 13h18M10 12v2.5M14 12v2.5"/>',
    more: '<path d="M4 7h16M4 12h16M4 17h16"/>'
  };
  function svg(name, cls) {
    const body = P[name] || P.pin;
    return `<svg class="ic${cls ? " " + cls : ""}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${body}</svg>`;
  }
  window.Icons = { svg, has: name => !!P[name], names: Object.keys(P) };
})();
