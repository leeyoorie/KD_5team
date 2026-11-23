(() => {
  const $ = (s) => document.querySelector(s);
  const TYPES = {
    cctv: "CCTV",
    bell: "안심벨",
    cafe: "카페",
    restaurant: "밥집"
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
  const groups = { cctv: [], bell: [], cafe: [], restaurant: [] };
  PLACES.forEach((p) => {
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
  });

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

  function updateMePosition(c) {
    const pos = new kakao.maps.LatLng(c.latitude, c.longitude);
    if (!meOv) {
      const d = document.createElement("div"); d.className = "me";
      meOv = new kakao.maps.CustomOverlay({ position: pos, content: d, zIndex: 4 });
    }
    meOv.setPosition(pos);
    meOv.setMap(map);
    map.panTo(pos);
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
