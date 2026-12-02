(() => {
  const $ = (s) => document.querySelector(s);
  const TYPES = {
    cctv: "CCTV",
    cafe: "카페",
    restaurant: "밥집",
    bus: "버스정류장"
  };

  if (!window.kakao || !window.kakao.maps) {
    const map = $("#map");
    map.innerHTML = '<div style="display:grid;place-items:center;height:100%;color:#94a1ba;text-align:center;padding:24px;">카카오 지도를 불러오지 못했습니다.<br>카카오 콘솔에서 이 주소를 등록했는지 확인해 주세요.<br>http://127.0.0.1:5500</div>';
    return;
  }

  const ll = (p) => new kakao.maps.LatLng(p.lat, p.lng);

  const map = new kakao.maps.Map($("#map"), { center: ll(CONFIG.center), level: CONFIG.level });

  /* ---------- 알림 ---------- */
  let tt;
  function toast(msg) {
    const t = $("#toast");
    t.textContent = msg; t.classList.add("show");
    clearTimeout(tt); tt = setTimeout(() => t.classList.remove("show"), 3200);
  }

  /* ---------- 마커 ---------- */
  const groups = { cctv: [], cafe: [], restaurant: [], bus: [] };
  function addMarker(p) {
    if (!groups[p.type]) return;
    const el = document.createElement("button");
    el.className = "mk " + p.type;
    if (p.type === "cafe" || p.type === "restaurant") {
      el.textContent = "★";
    }
    el.setAttribute("aria-label", TYPES[p.type] + ": " + p.name);
    el.addEventListener("click", () => showSheet(p));
    const ov = new kakao.maps.CustomOverlay({ position: ll(p), content: el, zIndex: 3 });
    ov.setMap(map);
    groups[p.type].push(ov);
  }
  PLACES.forEach(addMarker);

  /* ---------- 버스정류장: 가는 길 주변을 카카오맵에서 자동 검색 ---------- */
  const BUS_RANGE = 60; // 가는 길에서 이 거리(m) 안의 정류장만 표시
  function loadBusStops() {
    const chip = document.querySelector('.chip[data-t="bus"]');
    const done = () => {
      if (chip && !chip.classList.contains("on")) groups.bus.forEach((o) => o.setMap(null));
      const b = chip && chip.querySelector("b");
      if (b) b.textContent = groups.bus.length;
      if (!groups.bus.length) toast("가는 길 주변 버스정류장을 찾지 못했어요.");
    };
    if (!kakao.maps.services || ROUTE.length < 2) return done();

    const M = 6371000, rad = Math.PI / 180, lat0 = ROUTE[0].lat * rad;
    const xy = (p) => ({ x: p.lng * rad * M * Math.cos(lat0), y: p.lat * rad * M });
    const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

    // 가는 길을 약 80m 간격의 점으로 나눠 각 점 주변을 검색
    const samples = [];
    for (let i = 0; i < ROUTE.length - 1; i++) {
      const a = ROUTE[i], b = ROUTE[i + 1];
      const n = Math.max(1, Math.ceil(gap(xy(a), xy(b)) / 80));
      for (let k = 0; k < n; k++) {
        samples.push({ lat: a.lat + (b.lat - a.lat) * k / n, lng: a.lng + (b.lng - a.lng) * k / n });
      }
    }
    samples.push(ROUTE[ROUTE.length - 1]);

    const segs = ROUTE.slice(0, -1).map((a, i) => [xy(a), xy(ROUTE[i + 1])]);
    const nearRoute = (p) => {
      const q = xy(p);
      return segs.some(([a, b]) => {
        const dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
        let t = l ? ((q.x - a.x) * dx + (q.y - a.y) * dy) / l : 0;
        t = Math.max(0, Math.min(1, t));
        return Math.hypot(q.x - (a.x + t * dx), q.y - (a.y + t * dy)) <= BUS_RANGE;
      });
    };

    const ps = new kakao.maps.services.Places();
    const seen = new Set();
    let pending = samples.length;
    samples.forEach((s) => {
      ps.keywordSearch("버스정류장", (data, status) => {
        if (status === kakao.maps.services.Status.OK) {
          data.forEach((d) => {
            if (seen.has(d.id)) return;
            if (!/정류장|정류소/.test(d.place_name) && !/버스/.test(d.category_name || "")) return;
            const p = { lat: parseFloat(d.y), lng: parseFloat(d.x) };
            if (!nearRoute(p)) return;
            seen.add(d.id);
            addMarker({ type: "bus", name: d.place_name, lat: p.lat, lng: p.lng, note: d.address_name || "" });
          });
        }
        if (--pending === 0) done();
      }, {
        location: new kakao.maps.LatLng(s.lat, s.lng),
        radius: 100,
        sort: kakao.maps.services.SortBy.DISTANCE
      });
    });
  }

  /* ---------- 경로 ---------- */
  const routeItems = [];
  if (ROUTE.length > 1) {
    const line = new kakao.maps.Polyline({
      path: ROUTE.map(ll), strokeWeight: 5, strokeColor: "#ffd84d",
      strokeOpacity: 0.95, strokeStyle: "shortdash"
    });
    line.setMap(map);
    routeItems.push(line);
    ROUTE.filter((p) => p.label).forEach((p) => {
      const d = document.createElement("div");
      d.className = "lbl"; d.textContent = p.label;
      const ov = new kakao.maps.CustomOverlay({ position: ll(p), content: d, zIndex: 2 });
      ov.setMap(map);
      routeItems.push(ov);
    });
  }

  /* ---------- 토글 칩 ---------- */
  document.querySelectorAll(".chip").forEach((chip) => {
    const t = chip.dataset.t;
    const b = chip.querySelector("b");
    if (b && groups[t]) b.textContent = groups[t].length;
    chip.addEventListener("click", () => {
      const on = chip.classList.toggle("on");
      (t === "route" ? routeItems : groups[t]).forEach((o) => o.setMap(on ? map : null));
    });
  });

  loadBusStops();

  /* ---------- 보기 전환 ---------- */
  function view(name) {
    if (name === "route" && ROUTE.length > 1) {
      const b = new kakao.maps.LatLngBounds();
      ROUTE.forEach((p) => b.extend(ll(p)));
      map.setBounds(b, 130, 40, 260, 40);
    } else {
      map.setLevel(CONFIG.level);
      map.setCenter(ll(CONFIG.center));
    }
  }
  document.querySelectorAll(".view").forEach((v) => v.addEventListener("click", () => view(v.dataset.v)));
  view("route");

  /* ---------- 마커 정보 카드 ---------- */
  function showSheet(p) {
    const tag = $("#sType");
    tag.textContent = TYPES[p.type];
    tag.className = "tag " + p.type;
    $("#sName").textContent = p.name;
    $("#sNote").textContent = p.note || "";
    $("#sheet").hidden = false;
  }
  $("#sClose").addEventListener("click", () => ($("#sheet").hidden = true));

  /* ---------- 현재 위치 ---------- */
  function getPos() {
    return new Promise((ok, no) => {
      if (!navigator.geolocation) return no(new Error("unsupported"));
      navigator.geolocation.getCurrentPosition((p) => ok(p.coords), no,
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 });
    });
  }
  let meOv;
  let watchId = null;
  const locBtn = $("#locBtn");

  function updateMePosition(c, pan = true) {
    const pos = new kakao.maps.LatLng(c.latitude, c.longitude);
    if (!meOv) {
      const d = document.createElement("div"); d.className = "me";
      meOv = new kakao.maps.CustomOverlay({ position: pos, content: d, zIndex: 4 });
    }
    meOv.setPosition(pos);
    meOv.setMap(map);
    if (pan) map.panTo(pos);
  }

  function stopLocationTracking() {
    if (watchId !== null) {
      navigator.geolocation.clearWatch(watchId);
      watchId = null;
    }
    if (meOv) meOv.setMap(null);
    locBtn.textContent = "내 위치";
    locBtn.classList.remove("tracking");
    locBtn.setAttribute("aria-pressed", "false");
  }

  locBtn.setAttribute("aria-pressed", "false");
  locBtn.addEventListener("click", () => {
    if (!navigator.geolocation) {
      toast("이 브라우저에서는 위치 기능을 사용할 수 없어요.");
      return;
    }

    if (watchId !== null) {
      stopLocationTracking();
      toast("실시간 위치 추적을 껐어요.");
      return;
    }

    watchId = navigator.geolocation.watchPosition(
      (p) => {
        updateMePosition(p.coords);
        locBtn.textContent = "추적 중 끄기";
        locBtn.classList.add("tracking");
        locBtn.setAttribute("aria-pressed", "true");
      },
      (e) => {
        stopLocationTracking();
        toast("위치를 가져오지 못했어요. 브라우저의 위치 권한을 확인해 주세요.");
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 1000 }
    );
    locBtn.textContent = "위치 찾는 중";
  });

  window.addEventListener("pagehide", stopLocationTracking);

  /* ---------- 소리 안내: 소사역까지 남은 거리를 음성으로 알려줘요 ---------- */
  const GUIDE_NAME = (ROUTE[0] && ROUTE[0].label) || "소사역"; // 목적지 = 가는 길의 첫 점
  const guideBtn = $("#guideBtn");
  const G = { watch: null, wake: null, started: false, soon: false, nextMark: 0, lastSpoken: 0, lastOff: 0 };

  // 경로 위 위치 계산 (미터 단위): 내 위치가 길에서 얼마나 떨어졌는지, 소사역까지 길을 따라 몇 m 남았는지
  const GR = 6371000, GRAD = Math.PI / 180, GLAT0 = ROUTE[0].lat * GRAD;
  const gxy = (lat, lng) => ({ x: lng * GRAD * GR * Math.cos(GLAT0), y: lat * GRAD * GR });
  const GP = ROUTE.map((p) => gxy(p.lat, p.lng));
  const GCUM = [0];
  for (let i = 1; i < GP.length; i++) GCUM[i] = GCUM[i - 1] + Math.hypot(GP[i].x - GP[i - 1].x, GP[i].y - GP[i - 1].y);
  function locateOnRoute(lat, lng) {
    const q = gxy(lat, lng);
    let best = { off: Infinity, along: 0 };
    for (let i = 0; i < GP.length - 1; i++) {
      const a = GP[i], b = GP[i + 1], dx = b.x - a.x, dy = b.y - a.y, l = dx * dx + dy * dy;
      let u = l ? ((q.x - a.x) * dx + (q.y - a.y) * dy) / l : 0;
      u = Math.max(0, Math.min(1, u));
      const off = Math.hypot(q.x - (a.x + u * dx), q.y - (a.y + u * dy));
      if (off < best.off) best = { off, along: GCUM[i] + u * Math.sqrt(l) };
    }
    return best;
  }

  const round10 = (n) => Math.max(10, Math.round(n / 10) * 10);
  function say(text) {
    G.lastSpoken = Date.now();
    if (!("speechSynthesis" in window)) return;
    try {
      speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "ko-KR"; u.rate = 0.95;
      const v = speechSynthesis.getVoices().find((x) => /^ko/i.test(x.lang));
      if (v) u.voice = v;
      speechSynthesis.speak(u);
    } catch (e) {}
  }

  function stopGuide(keepSpeech) {
    if (G.watch !== null) { navigator.geolocation.clearWatch(G.watch); G.watch = null; }
    try { if (G.wake) G.wake.release(); } catch (e) {}
    G.wake = null;
    if (!keepSpeech) { try { speechSynthesis.cancel(); } catch (e) {} }
    guideBtn.textContent = "소리 안내 켜기";
    guideBtn.classList.remove("tracking");
    guideBtn.setAttribute("aria-pressed", "false");
  }

  function onGuideFix(c) {
    if (c.accuracy > 100) return; // 위치 오차가 너무 크면 건너뜀
    const first = !G.started;
    updateMePosition(c, first);
    const { off, along } = locateOnRoute(c.latitude, c.longitude);
    const r = Math.round(along);
    const now = Date.now();
    guideBtn.textContent = GUIDE_NAME + "까지 " + r + "m · 끄기";

    if (first) {
      G.started = true;
      if (off > 150) {
        say("지금 위치가 안내 길에서 멀어요. 지도의 노란 길 근처에서 다시 켜 주세요.");
        return stopGuide(true);
      }
      if (r <= 20) {
        say(GUIDE_NAME + " 바로 앞이에요.");
        return stopGuide(true);
      }
      G.nextMark = Math.floor((r - 1) / 100) * 100;
      say("안심 귀갓길 안내를 시작할게요. " + GUIDE_NAME + "까지 약 " + round10(r) + "미터 남았어요. 제가 옆에서 같이 갈게요.");
      return;
    }
    if (off > 80) { // 길에서 벗어남
      if (now - G.lastOff > 30000) { G.lastOff = now; say("길에서 벗어났어요. 지도의 노란 길을 확인해 주세요."); }
      return;
    }
    if (r <= 20) {
      say(GUIDE_NAME + "에 도착했어요! 안전하게 잘 왔어요.");
      return stopGuide(true);
    }
    if (r <= 60 && !G.soon) {
      G.soon = true; G.nextMark = 0;
      say("곧 도착해! " + GUIDE_NAME + "이 바로 앞이에요. 조금만 더 힘내요!");
      return;
    }
    if (r > 60 && G.nextMark >= 100 && r <= G.nextMark) {
      say(GUIDE_NAME + "까지 " + G.nextMark + "미터 남았어요.");
      G.nextMark = Math.floor((r - 1) / 100) * 100;
      return;
    }
    if (r > 60 && now - G.lastSpoken > 40000) { // 말이 없는 구간에도 가끔 안부
      say("잘 가고 있어요. " + GUIDE_NAME + "까지 약 " + round10(r) + "미터 남았어요.");
    }
  }

  function startGuide() {
    if (!navigator.geolocation) return toast("이 브라우저에서는 위치 기능을 사용할 수 없어요.");
    if (!("speechSynthesis" in window)) toast("이 브라우저는 음성 안내를 지원하지 않아요. 화면의 거리 표시만 보여드려요.");
    Object.assign(G, { started: false, soon: false, nextMark: 0, lastOff: 0 });
    say("안내를 시작할게요. 위치를 찾고 있어요."); // 눌렀을 때 바로 말해야 아이폰에서도 소리가 나요
    guideBtn.textContent = "위치 찾는 중";
    guideBtn.classList.add("tracking");
    guideBtn.setAttribute("aria-pressed", "true");
    G.watch = navigator.geolocation.watchPosition(
      (p) => onGuideFix(p.coords),
      (e) => {
        if (e.code === 1) { stopGuide(); toast("위치 권한이 꺼져 있어요. 브라우저에서 위치를 허용해 주세요."); }
      },
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 1000 }
    );
    try { // 안내 중에는 화면이 꺼지지 않게
      if (navigator.wakeLock) navigator.wakeLock.request("screen").then((l) => { G.wake = l; }).catch(() => {});
    } catch (e) {}
  }

  guideBtn.addEventListener("click", () => {
    if (G.watch !== null) { stopGuide(); toast("소리 안내를 껐어요."); } else startGuide();
  });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && G.watch !== null && navigator.wakeLock) {
      navigator.wakeLock.request("screen").then((l) => { G.wake = l; }).catch(() => {});
    }
  });
  window.addEventListener("pagehide", () => stopGuide());

  /* ---------- 보호자 연락처 (이 기기에만 저장) ---------- */
  const KEY = "safemap.guardians";
  const load = () => { try { return localStorage.getItem(KEY) || ""; } catch (e) { return ""; } };
  const save = (v) => { try { localStorage.setItem(KEY, v); return true; } catch (e) { return false; } };
  const nums = (s) => s.split(/[,;\n]+/).map((x) => x.replace(/[^\d+]/g, "")).filter((x) => x.length >= 8);

  const dlg = $("#dlg");
  function openDlg() { $("#phones").value = load(); dlg.showModal(); }
  $("#setBtn").addEventListener("click", openDlg);
  $("#dClose").addEventListener("click", () => dlg.close());
  $("#dDel").addEventListener("click", () => { save(""); $("#phones").value = ""; toast("연락처를 삭제했어요."); });
  $("#dSave").addEventListener("click", () => {
    const list = nums($("#phones").value);
    if (!list.length) return toast("올바른 전화번호를 입력해 주세요.");
    if (!save(list.join(","))) return toast("이 브라우저에서는 저장할 수 없어요.");
    dlg.close(); toast("보호자 " + list.length + "명을 저장했어요.");
  });

  /* ---------- 보호자에게 위치 문자 ---------- */
  $("#sendBtn").addEventListener("click", async () => {
    const list = nums(load());
    if (!list.length) { toast("먼저 보호자 연락처를 등록해 주세요."); return openDlg(); }
    let text;
    try {
      const c = await getPos();
      const url = "https://map.kakao.com/link/map/" + encodeURIComponent("내 위치") + "," + c.latitude + "," + c.longitude;
      text = "[안심지도] 도움이 필요해요. 제 현재 위치예요. (오차 약 " + Math.round(c.accuracy) + "m)\n" + url;
    } catch (e) {
      text = "[안심지도] 도움이 필요해요. 위치를 가져오지 못했어요. 바로 연락 주세요.";
      toast("위치를 가져오지 못해 위치 없이 문자를 준비했어요.");
    }
    const sep = /iPad|iPhone|iPod/.test(navigator.userAgent) ? "&" : "?";
    location.href = "sms:" + list.join(",") + sep + "body=" + encodeURIComponent(text);
  });

  /* ---------- 좌표 찾기 모드: 주소 끝에 #dev ---------- */
  if (location.hash === "#dev") {
    const pts = [];
    const trace = new kakao.maps.Polyline({ path: [], strokeWeight: 4, strokeColor: "#ff4d4d", strokeOpacity: 0.9 });
    trace.setMap(map);
    const refresh = () => {
      trace.setPath(pts.map(ll));
      const s = pts.map((p) => "  { lat: " + p.lat.toFixed(6) + ", lng: " + p.lng.toFixed(6) + " },").join("\n");
      console.log(s);
      try { navigator.clipboard.writeText(s); } catch (err) {}
      toast("점 " + pts.length + "개 복사됨 (우클릭: 마지막 점 취소)");
    };
    toast("좌표 찾기: 소사역부터 길을 따라 차례로 누르세요.");
    kakao.maps.event.addListener(map, "click", (e) => {
      pts.push({ lat: e.latLng.getLat(), lng: e.latLng.getLng() });
      refresh();
    });
    kakao.maps.event.addListener(map, "rightclick", () => { pts.pop(); refresh(); });
  }
})();
