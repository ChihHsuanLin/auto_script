(() => {
  "use strict";

  const OFFICES = [
    {
      id: "TW",
      code: "TW",
      name: "Taiwan",
      iana: "Asia/Taipei",
      pickerSub: "Taiwan",
    },
    {
      id: "GDL",
      code: "GDL",
      name: "Guadalajara",
      iana: "America/Mexico_City",
      pickerSub: "Guadalajara",
    },
    {
      id: "HOU",
      code: "HOU",
      name: "Houston",
      iana: "America/Chicago",
      pickerSub: "Houston",
    },
    {
      id: "SJLA",
      code: "SJ / LA",
      name: "San Jose / Los Angeles",
      iana: "America/Los_Angeles",
      pickerSub: "San Jose / LA",
      sameZone: true,
    },
  ];

  const WORLD_CITIES = [
    { name: "UTC", country: "Worldwide", iana: "Etc/UTC", lat: 0, lon: 0 },
    { name: "London", country: "United Kingdom", iana: "Europe/London", lat: 51.5074, lon: -0.1278 },
    { name: "Paris", country: "France", iana: "Europe/Paris", lat: 48.8566, lon: 2.3522 },
    { name: "Berlin", country: "Germany", iana: "Europe/Berlin", lat: 52.52, lon: 13.405 },
    { name: "Dubai", country: "United Arab Emirates", iana: "Asia/Dubai", lat: 25.2048, lon: 55.2708 },
    { name: "Mumbai", country: "India", iana: "Asia/Kolkata", lat: 19.076, lon: 72.8777 },
    { name: "Singapore", country: "Singapore", iana: "Asia/Singapore", lat: 1.3521, lon: 103.8198 },
    { name: "Hong Kong", country: "Hong Kong", iana: "Asia/Hong_Kong", lat: 22.3193, lon: 114.1694 },
    { name: "Tokyo", country: "Japan", iana: "Asia/Tokyo", lat: 35.6762, lon: 139.6503 },
    { name: "Seoul", country: "South Korea", iana: "Asia/Seoul", lat: 37.5665, lon: 126.978 },
    { name: "Sydney", country: "Australia", iana: "Australia/Sydney", lat: -33.8688, lon: 151.2093 },
    { name: "Auckland", country: "New Zealand", iana: "Pacific/Auckland", lat: -36.8509, lon: 174.7645 },
    { name: "Sao Paulo", country: "Brazil", iana: "America/Sao_Paulo", lat: -23.5558, lon: -46.6396 },
    { name: "New York", country: "United States", iana: "America/New_York", lat: 40.7128, lon: -74.006 },
    { name: "Chicago", country: "United States", iana: "America/Chicago", lat: 41.8781, lon: -87.6298 },
    { name: "Denver", country: "United States", iana: "America/Denver", lat: 39.7392, lon: -104.9903 },
    { name: "Vancouver", country: "Canada", iana: "America/Vancouver", lat: 49.2827, lon: -123.1207 },
    { name: "Mexico City", country: "Mexico", iana: "America/Mexico_City", lat: 19.4326, lon: -99.1332 },
    { name: "Taipei", country: "Taiwan", iana: "Asia/Taipei", lat: 25.033, lon: 121.5654 },
    { name: "Los Angeles", country: "United States", iana: "America/Los_Angeles", lat: 34.0522, lon: -118.2437 },
  ];

  const els = {
    updateMeta: document.getElementById("updateMeta"),
    officePicker: document.getElementById("officePicker"),
    officeGrid: document.getElementById("officeGrid"),
    relativeBase: document.getElementById("relativeBase"),
    dPlusList: document.getElementById("dPlusList"),
    dMinusList: document.getElementById("dMinusList"),
    dawnList: document.getElementById("dawnList"),
  };

  let selectedOfficeId = detectDefaultOfficeId();

  function detectDefaultOfficeId() {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
      const match = OFFICES.find((o) => o.iana === tz);
      if (match) return match.id;
    } catch (_) {
      /* ignore */
    }
    return "TW";
  }

  function getSelectedOffice() {
    return OFFICES.find((o) => o.id === selectedOfficeId) || OFFICES[0];
  }

  function partsFor(date, iana) {
    const fmt = new Intl.DateTimeFormat("en-US", {
      timeZone: iana,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      weekday: "short",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    });
    const map = {};
    for (const p of fmt.formatToParts(date)) {
      if (p.type !== "literal") map[p.type] = p.value;
    }
    return map;
  }

  function formatDateTime(date, iana) {
    const p = partsFor(date, iana);
    const weekday = (p.weekday || "").replace(/\.$/, "");
    return `${p.year}-${p.month}-${p.day} (${weekday}) ${p.hour}:${p.minute}:${p.second}`;
  }

  function localYmd(date, iana) {
    const p = partsFor(date, iana);
    return `${p.year}-${p.month}-${p.day}`;
  }

  function localHour(date, iana) {
    return Number(partsFor(date, iana).hour);
  }

  function ymdToUtcNoonMs(ymd) {
    const [y, m, d] = ymd.split("-").map(Number);
    return Date.UTC(y, m - 1, d, 12, 0, 0);
  }

  function shiftYmd(ymd, dayDelta) {
    const ms = ymdToUtcNoonMs(ymd) + dayDelta * 86400000;
    const dt = new Date(ms);
    const y = dt.getUTCFullYear();
    const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
    const d = String(dt.getUTCDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }

  function getOffsetMinutes(date, iana) {
    const dtf = new Intl.DateTimeFormat("en-US", {
      timeZone: iana,
      timeZoneName: "longOffset",
    });
    const tzName = dtf.formatToParts(date).find((p) => p.type === "timeZoneName")?.value || "";
    // GMT, GMT+8, GMT-07:00, UTC+5:30, etc.
    if (tzName === "GMT" || tzName === "UTC") return 0;
    const m = tzName.match(/(?:GMT|UTC)([+-])(\d{1,2})(?::?(\d{2}))?/);
    if (!m) {
      // Fallback: difference via locale string trick
      const asUtc = new Date(date.toLocaleString("en-US", { timeZone: "UTC" }));
      const asLocal = new Date(date.toLocaleString("en-US", { timeZone: iana }));
      return Math.round((asLocal - asUtc) / 60000);
    }
    const sign = m[1] === "-" ? -1 : 1;
    const hours = Number(m[2]);
    const mins = Number(m[3] || 0);
    return sign * (hours * 60 + mins);
  }

  function formatOffset(offsetMinutes) {
    const sign = offsetMinutes >= 0 ? "+" : "-";
    const abs = Math.abs(offsetMinutes);
    const h = Math.floor(abs / 60);
    const m = abs % 60;
    return m === 0 ? `UTC${sign}${h}` : `UTC${sign}${h}:${String(m).padStart(2, "0")}`;
  }

  function dstLabel(date, iana) {
    const year = Number(partsFor(date, iana).year);
    const jan = getOffsetMinutes(new Date(Date.UTC(year, 0, 15, 12)), iana);
    const jul = getOffsetMinutes(new Date(Date.UTC(year, 6, 15, 12)), iana);
    if (jan === jul) return "No DST";
    const dstSide = Math.max(jan, jul);
    const now = getOffsetMinutes(date, iana);
    return now === dstSide ? "DST" : "Standard";
  }

  function zoneInfo(date, iana) {
    const offset = getOffsetMinutes(date, iana);
    return {
      datetime: formatDateTime(date, iana),
      ymd: localYmd(date, iana),
      hour: localHour(date, iana),
      offsetLabel: formatOffset(offset),
      dst: dstLabel(date, iana),
    };
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderPicker() {
    els.officePicker.innerHTML = OFFICES.map((o) => {
      const checked = o.id === selectedOfficeId;
      return `<button type="button" class="picker-btn" role="radio" aria-checked="${checked}" data-id="${o.id}">
        ${escapeHtml(o.code)}
        <span class="sub">${escapeHtml(o.pickerSub)}</span>
      </button>`;
    }).join("");
  }

  function renderOffices(now) {
    els.officeGrid.innerHTML = OFFICES.map((o) => {
      const info = zoneInfo(now, o.iana);
      const isMe = o.id === selectedOfficeId;
      const dstClass = info.dst === "DST" ? "tag dst" : "tag";
      const same = o.sameZone ? `<span class="tag same-zone">Same zone</span>` : "";
      const badge = isMe ? `<span class="badge">You are here</span>` : "";
      return `<article class="office-card${isMe ? " is-me" : ""}">
        <div class="top">
          <span class="code">${escapeHtml(o.code)}</span>
          <span class="name">${escapeHtml(o.name)}</span>
          ${badge}
        </div>
        <div class="datetime">${escapeHtml(info.datetime)}</div>
        <div class="tags">
          <span class="tag">${escapeHtml(info.offsetLabel)}</span>
          <span class="${dstClass}">${escapeHtml(info.dst)}</span>
          ${same}
        </div>
      </article>`;
    }).join("");
  }

  function formatCoords(lat, lon) {
    return `${Number(lat).toFixed(4)}, ${Number(lon).toFixed(4)}`;
  }

  function cityPayload(city, datetime) {
    return {
      name: city.name,
      country: city.country,
      datetime,
      lat: city.lat,
      lon: city.lon,
      coords: formatCoords(city.lat, city.lon),
    };
  }

  function listHtml(items) {
    if (!items.length) {
      return `<li class="empty">None right now</li>`;
    }
    return items
      .map((item) => {
        const label = `${item.name}, ${item.country}`;
        return `<li class="city-row">
          <div class="city-main">
            <span class="city-name">${escapeHtml(label)}</span>
            <span class="city-time">${escapeHtml(item.datetime)}</span>
          </div>
          <div class="city-coords">
            <span class="coords-text">${escapeHtml(item.coords)}</span>
            <button type="button" class="copy-coords-btn" data-coords="${escapeHtml(item.coords)}" aria-label="Copy coordinates for ${escapeHtml(label)}">Copy</button>
          </div>
        </li>`;
      })
      .join("");
  }

  function showCopyToast(message) {
    let toast = document.getElementById("copyToast");
    if (!toast) {
      toast = document.createElement("div");
      toast.id = "copyToast";
      toast.className = "copy-toast";
      toast.setAttribute("role", "status");
      document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add("is-visible");
    clearTimeout(showCopyToast._timer);
    showCopyToast._timer = setTimeout(() => {
      toast.classList.remove("is-visible");
    }, 1600);
  }

  async function copyCoords(text) {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.setAttribute("readonly", "");
        ta.style.position = "fixed";
        ta.style.left = "-9999px";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      showCopyToast(`Copied: ${text}`);
    } catch (_) {
      showCopyToast("Copy failed");
    }
  }

  function renderRelative(now) {
    const me = getSelectedOffice();
    const meInfo = zoneInfo(now, me.iana);
    els.relativeBase.textContent = `Base: ${me.code} · ${meInfo.datetime}`;

    const plusYmd = shiftYmd(meInfo.ymd, 1);
    const minusYmd = shiftYmd(meInfo.ymd, -1);

    const dPlus = [];
    const dMinus = [];
    const dawn = [];

    for (const city of WORLD_CITIES) {
      if (city.iana === me.iana) {
        // Still allow dawn list for same zone; skip D±1
        const info = zoneInfo(now, city.iana);
        if (info.hour >= 3 && info.hour < 4) {
          dawn.push(cityPayload(city, info.datetime));
        }
        continue;
      }

      const info = zoneInfo(now, city.iana);
      if (info.ymd === plusYmd) dPlus.push(cityPayload(city, info.datetime));
      if (info.ymd === minusYmd) dMinus.push(cityPayload(city, info.datetime));
      if (info.hour >= 3 && info.hour < 4) dawn.push(cityPayload(city, info.datetime));
    }

    els.dPlusList.innerHTML = listHtml(dPlus);
    els.dMinusList.innerHTML = listHtml(dMinus);
    els.dawnList.innerHTML = listHtml(dawn);
  }

  function tick() {
    const now = new Date();
    els.updateMeta.textContent = `Live · refreshes every second`;
    renderOffices(now);
    renderRelative(now);
  }

  els.officePicker.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-id]");
    if (!btn) return;
    selectedOfficeId = btn.getAttribute("data-id");
    renderPicker();
    tick();
  });

  document.addEventListener("click", (e) => {
    const btn = e.target.closest(".copy-coords-btn");
    if (!btn) return;
    e.preventDefault();
    const coords = btn.getAttribute("data-coords");
    if (coords) copyCoords(coords);
  });

  renderPicker();
  tick();
  setInterval(tick, 1000);
})();
