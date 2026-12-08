/* ============================================================
   photos.js — photos de progression : fiche, repères, comparer

   Chaque photo reçoit une pose (face, profil, dos) et deux repères
   touchés à la main (les yeux en face). Pour comparer, chaque photo
   est tournée, agrandie et déplacée pour que ses deux repères
   tombent pile sur ceux de la photo de référence : la tête reste
   immobile d'une photo à l'autre et seul le corps change.
   ============================================================ */

const MOIS_P = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
const MOIS_PC = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];
function photoDateShort(d) {
  const x = new Date(d + "T00:00:00");
  return `${x.getDate()} ${MOIS_PC[x.getMonth()]} ${x.getFullYear()}`;
}
function photoDate(d) {
  const x = new Date(d + "T00:00:00");
  return `${x.getDate()} ${MOIS_P[x.getMonth()]} ${x.getFullYear()}`;
}

/* « 3 semaines », « 2 mois », « 1 an et 4 mois » */
function spanLabel(d1, d2) {
  const n = Math.abs(Math.round((new Date(d2 + "T00:00:00") - new Date(d1 + "T00:00:00")) / 86400000));
  if (n < 14) return `${n} jour${n > 1 ? "s" : ""}`;
  if (n < 60) return `${Math.round(n / 7)} semaines`;
  if (n < 365) return `${Math.round(n / 30.44)} mois`;
  const y = Math.floor(n / 365.25), m = Math.round((n - y * 365.25) / 30.44);
  return `${y} an${y > 1 ? "s" : ""}${m > 0 && m < 12 ? ` et ${m} mois` : ""}`;
}
function weightDelta(d1, d2) {
  const a = bodyweightOn(d1), b = bodyweightOn(d2);
  if (a == null || b == null) return "";
  const d = Math.round((b - a) * 10) / 10;
  return d === 0 ? "même poids" : `${d > 0 ? "+" : "−"}${fmt(Math.abs(d))} lb`;
}

/* Les visionneuses entrent en fondu avec un léger zoom, et sortent
   par le même chemin. Ressort critique : rien n'a été lancé. */
function pvSpring(el) {
  if (!el._s) {
    el._s = new Spring(0, { response: 0.34, damping: 1, restDelta: 0.002, onUpdate: (v) => {
      el.style.opacity = String(v);
      el.style.transform = `scale(${0.965 + 0.035 * v})`;
    }, onRest: () => { if (el._s.t === 0) el.hidden = true; } });
  }
  return el._s;
}
function pvShow(el) { el.hidden = false; pvSpring(el).to(1); }
function pvHide(el) { pvSpring(el).to(0); }

function loadImg(src) {
  return new Promise((res) => {
    const i = new Image();
    i.onload = () => res(i);
    i.onerror = () => res(null);
    i.src = src;
  });
}

/* ══════════════════════════════════════════════════════════
   FICHE D'UNE PHOTO — date, pose, repères, supprimer
   ══════════════════════════════════════════════════════════ */
async function photoSheet(id, isNew = false) {
  const p = (await allPhotos()).find((x) => x.id === id);
  if (!p) return;
  let pose = p.pose || null, pts = p.pts || null;

  openSheet(
    `<p class="sheet-kicker">${isNew ? "Nouvelle photo" : "Photo"}</p>
     <div class="ps-prev" id="ps-prev">
       <img src="${p.dataUrl}" alt="Photo du ${esc(p.date)}">
       <span class="ps-pt" id="ps-p1" hidden></span><span class="ps-pt" id="ps-p2" hidden></span>
     </div>
     <div class="field"><label for="ps-date">Date de la photo</label>
       <input class="input" id="ps-date" type="date" value="${esc(p.date)}" max="${today()}"></div>
     <p class="block-key">Pose</p>
     <div class="segmented" id="ps-pose" role="radiogroup" aria-label="Pose">${Object.entries(POSES).map(([k, v]) =>
       `<button type="button" data-pose="${k}" class="${k === pose ? "on" : ""}">${v.label}</button>`).join("")}</div>
     <button type="button" class="tile-btn ps-mark" id="ps-mark"></button>
     <p class="muted ps-note" id="ps-note"></p>
     ${ficheFoot("Enregistrer", "Supprimer la photo")}`
  );

  const paint = () => {
    [$("ps-p1"), $("ps-p2")].forEach((d, i) => {
      d.hidden = !pts;
      if (pts) { d.style.left = `${pts[i][0] * 100}%`; d.style.top = `${pts[i][1] * 100}%`; }
    });
    const b = $("ps-mark");
    b.classList.toggle("off", !pose);
    b.innerHTML = pts
      ? `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12.5 10 17 19 7"/></svg> Repères posés — refaire`
      : `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="8" cy="12" r="2.6"/><circle cx="16" cy="12" r="2.6"/></svg> ${pose ? POSES[pose].mark : "Marquer les repères"}`;
    $("ps-note").textContent = pts
      ? "Cette photo s'aligne sur les autres de la même pose dans Comparer."
      : pose ? "Deux touches, et la photo s'aligne sur les autres."
      : "Choisis la pose, puis marque deux repères pour pouvoir comparer.";
  };
  paint();

  $("ps-prev").addEventListener("click", () => {
    $("lightbox-img").src = p.dataUrl;
    $("lightbox").hidden = false;
  });

  $("ps-pose").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pose]");
    if (!b || b.dataset.pose === pose) return;
    /* Les repères appartiennent à une pose : les yeux d'une photo de
       face ne veulent rien dire pour une photo de dos. */
    if (pts && pose) pts = null;
    pose = b.dataset.pose;
    $("ps-pose").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    buzz(6);
    paint();
  });

  $("ps-mark").addEventListener("click", async () => {
    if (!pose) { toast("Choisis d'abord la pose"); pop($("ps-pose"), 1.04); return; }
    const got = await markPhoto(p.dataUrl, pose, pts);
    if (!got) return;
    pts = got;
    /* Enregistré tout de suite : c'est le travail le plus long de la
       fiche, il ne doit pas se perdre si la feuille est glissée. */
    try { await updatePhoto(id, { pose, pts }); } catch (_) { toast("Impossible d'enregistrer les repères"); return; }
    paint();
    renderPhotos();
    toast("Repères enregistrés");
  });

  $("fx-save").addEventListener("click", async () => {
    const date = $("ps-date").value || p.date;
    if (date > today()) { toast("La date ne peut pas être dans le futur"); return; }
    try { await updatePhoto(id, { date, pose, pts }); } catch (_) { toast("Impossible d'enregistrer"); return; }
    closeSheet();
    onSheetClose = () => { renderPhotos(); buzz(9); toast("Photo enregistrée"); };
  });

  $("fx-danger").addEventListener("click", () => {
    closeSheet();
    onSheetClose = () => confirmSheet("Supprimer cette photo ?", "Elle sera effacée définitivement de cet appareil.", "Supprimer", async () => {
      await removePhoto(id);
      renderPhotos();
      toast("Photo supprimée");
    });
  });
}

/* ══════════════════════════════════════════════════════════
   REPÈRES — toucher deux points, avec une loupe sous le doigt
   Retourne [[x, y], [x, y]] en fractions de l'image, ou null.
   ══════════════════════════════════════════════════════════ */
function markPhoto(dataUrl, pose, initial = null) {
  return new Promise((resolve) => {
    const ov = $("marker"), stage = $("mk-stage"), img = $("mk-img"), loupe = $("mk-loupe");
    const dots = [$("mk-d1"), $("mk-d2")];
    const steps = POSES[pose].steps;
    const Z = 3.4, LR = 60;              // grossissement et rayon de la loupe
    let pts = initial ? initial.map((q) => [...q]) : [null, null];
    let box = null, drag = null;
    const ac = new AbortController(), on = { signal: ac.signal };

    $("mk-title").textContent = POSES[pose].mark;
    loupe.innerHTML = `<img src="${dataUrl}" alt="" draggable="false">`;
    const limg = loupe.firstChild;

    const layout = () => {
      const iw = img.naturalWidth, ih = img.naturalHeight;
      if (!iw) return;
      const sw = stage.clientWidth, sh = stage.clientHeight;
      const s = Math.min(sw / iw, sh / ih);
      box = { x: (sw - iw * s) / 2, y: (sh - ih * s) / 2, w: iw * s, h: ih * s };
      Object.assign(img.style, { left: `${box.x}px`, top: `${box.y}px`, width: `${box.w}px`, height: `${box.h}px` });
      limg.style.width = `${box.w * Z}px`; limg.style.height = `${box.h * Z}px`;
      paint();
    };
    const paint = () => {
      if (!box) return;
      dots.forEach((d, i) => {
        d.hidden = !pts[i];
        if (pts[i]) d.style.transform = `translate3d(${box.x + pts[i][0] * box.w}px,${box.y + pts[i][1] * box.h}px,0)`;
      });
      const n = pts[0] ? (pts[1] ? 2 : 1) : 0;
      $("mk-step").innerHTML = n < 2
        ? `<span>${n + 1} sur 2</span>Touche ${esc(steps[n])}`
        : `<span>C'est prêt</span>Glisse un point pour l'ajuster, puis OK`;
      $("mk-ok").disabled = n < 2;
      $("mk-reset").classList.toggle("off", n === 0);
    };
    const showLoupe = (fx, fy, q) => {
      /* Au-dessus du doigt, ou dessous près du haut de l'écran. */
      const cy = fy - LR - 46 < 0 ? fy + LR + 46 : fy - LR - 46;
      const cx = Math.max(LR, Math.min(stage.clientWidth - LR, fx));
      loupe.hidden = false;
      loupe.style.transform = `translate3d(${cx}px,${cy}px,0)`;
      limg.style.transform = `translate3d(${LR - q[0] * box.w * Z}px,${LR - q[1] * box.h * Z}px,0)`;
    };
    const local = (e) => { const r = stage.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };

    stage.addEventListener("pointerdown", (e) => {
      if (!box || drag) return;
      const [fx, fy] = local(e);
      /* Un point existant près du doigt se reprend là où on l'a saisi ;
         sinon le doigt pose le prochain point manquant. */
      /* Tant qu'un point manque, il faut viser de près pour reprendre
         l'autre : sur une photo prise de loin, les yeux sont collés. */
      let i = -1, best = pts[0] && pts[1] ? 34 : 14;
      pts.forEach((q, k) => {
        if (!q) return;
        const d = Math.hypot(box.x + q[0] * box.w - fx, box.y + q[1] * box.h - fy);
        if (d < best) { best = d; i = k; }
      });
      let off = [0, 0];
      if (i >= 0) off = [box.x + pts[i][0] * box.w - fx, box.y + pts[i][1] * box.h - fy];
      else { i = pts[0] ? (pts[1] ? -1 : 1) : 0; }
      if (i < 0) return;
      drag = { id: e.pointerId, i, off };
      capture(stage, e.pointerId);
      move(fx, fy);
    }, on);
    const move = (fx, fy) => {
      const x = Math.max(0, Math.min(1, (fx + drag.off[0] - box.x) / box.w));
      const y = Math.max(0, Math.min(1, (fy + drag.off[1] - box.y) / box.h));
      pts[drag.i] = [x, y];
      showLoupe(fx, fy, pts[drag.i]);
      paint();
    };
    stage.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const [fx, fy] = local(e);
      move(fx, fy);
    }, on);
    const up = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      uncapture(stage, e.pointerId);
      drag = null;
      loupe.hidden = true;
      buzz(8);
      paint();
    };
    stage.addEventListener("pointerup", up, on);
    stage.addEventListener("pointercancel", up, on);

    const ro = new ResizeObserver(layout);
    const finish = (val) => {
      ac.abort(); ro.disconnect();
      loupe.hidden = true;
      pvHide(ov);
      resolve(val);
    };
    $("mk-reset").addEventListener("click", () => { pts = [null, null]; paint(); buzz(6); }, on);
    $("mk-cancel").addEventListener("click", () => finish(null), on);
    $("mk-ok").addEventListener("click", () => {
      if (!pts[0] || !pts[1]) return;
      if (Math.hypot((pts[0][0] - pts[1][0]) * box.w, (pts[0][1] - pts[1][1]) * box.h) < 6) {
        toast("Les deux points sont trop proches"); return;
      }
      buzz(9);
      finish(pts.map((q) => [Math.round(q[0] * 10000) / 10000, Math.round(q[1] * 10000) / 10000]));
    }, on);

    box = null;
    img.onload = () => { layout(); ro.observe(stage); };
    img.src = dataUrl;
    if (img.complete && img.naturalWidth) { layout(); ro.observe(stage); }
    paint();
    $("mk-step").innerHTML = `<span>1 sur 2</span>Touche ${esc(steps[0])}`;
    pvShow(ov);
  });
}

/* ══════════════════════════════════════════════════════════
   COMPARER — défilement, curseur avant/après, côte à côte
   ══════════════════════════════════════════════════════════ */
const CMP = { pose: null, mode: "film", list: [], idx: 0, a: null, b: null, wipe: 0.5, timer: 0, ro: null, ac: null };

/* Où la photo de référence se pose dans un cadre W × H.
   « fill » (côte à côte, cadres étroits) : un peu recadrée sur la
   largeur, centrée sur ses repères, repères vers le quart du haut
   pour garder le torse — on zoome ensuite au pincement. */
function refFit(ref, W, H, fill) {
  const w = ref.img.naturalWidth, h = ref.img.naturalHeight;
  if (!fill) {
    const s = Math.min(W / w, H / h);
    return { s, tx: (W - w * s) / 2, ty: (H - h * s) / 2 };
  }
  const clamp = (v, a, b) => Math.max(Math.min(a, b), Math.min(Math.max(a, b), v));
  const s = Math.min(H / h, W / (0.62 * w));
  const mx = (ref.pts[0][0] + ref.pts[1][0]) / 2 * w;
  const my = (ref.pts[0][1] + ref.pts[1][1]) / 2 * h;
  const tx = clamp(W / 2 - s * mx, W - w * s, 0);
  const ty = h * s >= H ? clamp(0.26 * H - s * my, H - h * s, 0) : (H - h * s) / 2;
  return { s, tx, ty };
}

/* La similitude (rotation + échelle + translation) qui envoie les
   deux repères de la photo sur ceux de la référence. En complexes :
   z = (q₂ − q₁) / (p₂ − p₁), puis t = q₁ − z·p₁. */
function alignTransform(ph, ref, W, H, fill) {
  const f = refFit(ref, W, H, fill);
  const rw = ref.img.naturalWidth, rh = ref.img.naturalHeight;
  const q = ref.pts.map(([x, y]) => [f.s * x * rw + f.tx, f.s * y * rh + f.ty]);
  const pw = ph.img.naturalWidth, phh = ph.img.naturalHeight;
  const p = ph.pts.map(([x, y]) => [x * pw, y * phh]);
  const vx = p[1][0] - p[0][0], vy = p[1][1] - p[0][1];
  const wx = q[1][0] - q[0][0], wy = q[1][1] - q[0][1];
  const d = vx * vx + vy * vy || 1;
  const a = (wx * vx + wy * vy) / d, b = (wy * vx - wx * vy) / d;
  const tx = q[0][0] - (a * p[0][0] - b * p[0][1]);
  const ty = q[0][1] - (b * p[0][0] + a * p[0][1]);
  return `matrix(${a},${b},${-b},${a},${tx},${ty})`;
}

function cmpImg(ph) {
  const i = document.createElement("img");
  i.className = "cmp-img";
  i.src = ph.dataUrl;
  i.alt = `Photo du ${ph.date}`;
  i.draggable = false;
  i.style.width = `${ph.img.naturalWidth}px`;
  i.style.height = `${ph.img.naturalHeight}px`;
  return i;
}

async function openCompare() {
  let photos = [];
  try { photos = await allPhotos(); } catch (_) { return; }
  const ready = photos.filter(photoReady);
  const imgs = await Promise.all(ready.map((p) => loadImg(p.dataUrl)));
  ready.forEach((p, i) => { p.img = imgs[i]; });
  const usable = ready.filter((p) => p.img && p.img.naturalWidth);
  const poses = Object.keys(POSES).filter((k) => usable.filter((p) => p.pose === k).length >= 2);
  if (!poses.length) { toast("Il faut deux photos de la même pose avec leurs repères"); return; }

  CMP.all = usable;
  CMP.poses = poses;
  if (!poses.includes(CMP.pose)) CMP.pose = poses.reduce((m, k) =>
    (usable.filter((p) => p.pose === k).length > usable.filter((p) => p.pose === m).length ? k : m), poses[0]);
  cmpPose(CMP.pose);

  const ov = $("compare");
  $("cmp-mode").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x.dataset.cmp === CMP.mode));
  pvShow(ov);
  cmpRender();
  if (!CMP.ro) {
    let w0 = 0, h0 = 0;
    CMP.ro = new ResizeObserver(() => {
      const s = $("cmp-stage");
      if (s.clientWidth === w0 && s.clientHeight === h0) return;
      w0 = s.clientWidth; h0 = s.clientHeight;
      if (!$("compare").hidden) cmpLayout();
    });
    CMP.ro.observe($("cmp-stage"));
  }
}

function cmpPose(pose) {
  CMP.pose = pose;
  /* Du plus ancien au plus récent : le temps avance vers la droite. */
  CMP.list = CMP.all.filter((p) => p.pose === pose)
    .sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : x.createdAt - y.createdAt));
  CMP.idx = CMP.list.length - 1;
  CMP.a = CMP.list[0].id;
  CMP.b = CMP.list[CMP.list.length - 1].id;
  $("cmp-poses").hidden = CMP.poses.length < 2;
  $("cmp-poses").innerHTML = CMP.poses.map((k) =>
    `<button type="button" class="chip${k === pose ? " on" : ""}" data-pose="${k}">${POSES[k].label}</button>`).join("");
}

const cmpGet = (id) => CMP.list.find((p) => p.id === id) || CMP.list[0];

function cmpStop() {
  clearInterval(CMP.timer); CMP.timer = 0;
  const f = $("cmp-stage").querySelector(".cmp-frame");
  if (f) f.classList.remove("playing");
  const b = $("cmp-play");
  if (b) b.innerHTML = PLAY_IC;
}
const PLAY_IC = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l10.5-6.5z"/></svg>`;
const PAUSE_IC = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5v14M16 5v14"/></svg>`;

/* Construit la scène et le pied pour le mode courant. */
function cmpRender() {
  cmpStop();
  /* La scène survit aux rendus : ses écouteurs, eux, repartent à zéro. */
  if (CMP.ac) CMP.ac.abort();
  CMP.ac = new AbortController();
  const stage = $("cmp-stage"), foot = $("cmp-foot");
  stage.innerHTML = ""; foot.innerHTML = "";

  if (CMP.mode === "film") {
    const frame = document.createElement("div");
    frame.className = "cmp-frame";
    CMP.list.forEach((p) => frame.appendChild(cmpImg(p)));
    stage.appendChild(frame);
    foot.innerHTML =
      `<div class="cmp-row">
         <div class="cmp-meta"><b id="cmp-date"></b><span id="cmp-sub"></span></div>
         <button class="icon-btn pv-icon cmp-play" id="cmp-play" aria-label="Lecture">${PLAY_IC}</button>
       </div>
       <div class="cmp-scrub" id="cmp-scrub">
         <div class="cmp-track">${CMP.list.map((_, i) =>
           `<span class="cmp-tick" style="left:${CMP.list.length > 1 ? (i / (CMP.list.length - 1)) * 100 : 0}%"></span>`).join("")}</div>
         <div class="cmp-thumb" id="cmp-thumb"></div>
       </div>`;
    bindFilm();
  } else {
    const wipe = CMP.mode === "wipe";
    if (wipe) {
      stage.innerHTML =
        `<div class="cmp-frame" id="cmp-under"></div>
         <div class="cmp-frame cmp-clip" id="cmp-over"></div>
         <span class="cmp-tag l">Avant</span><span class="cmp-tag r">Après</span>
         <div class="cmp-div" id="cmp-div"><span class="cmp-knob"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="m9 7-5 5 5 5M15 7l5 5-5 5"/></svg></span></div>`;
    } else {
      stage.innerHTML =
        `<div class="cmp-sides">
           <div class="cmp-pane" id="cmp-pa"><div class="cmp-zoom"></div><span class="cmp-tag b">Avant</span></div>
           <div class="cmp-pane" id="cmp-pb"><div class="cmp-zoom"></div><span class="cmp-tag b">Après</span></div>
         </div>`;
    }
    const opts = (sel) => CMP.list.map((p) =>
      `<option value="${esc(p.id)}"${p.id === sel ? " selected" : ""}>${esc(photoDateShort(p.date))}</option>`).join("");
    foot.innerHTML =
      `<div class="cmp-pair">
         <label class="cmp-pick"><span>Avant</span><select id="cmp-a">${opts(CMP.a)}</select><em id="cmp-wa"></em></label>
         <div class="cmp-gap" id="cmp-gap"></div>
         <label class="cmp-pick r"><span>Après</span><select id="cmp-b">${opts(CMP.b)}</select><em id="cmp-wb"></em></label>
       </div>`;
    const pick = () => {
      let a = $("cmp-a").value, b = $("cmp-b").value;
      /* « Avant » reste toujours la plus ancienne des deux. */
      if (cmpGet(a).date > cmpGet(b).date) [a, b] = [b, a];
      CMP.a = a; CMP.b = b;
      buzz(6);
      cmpRender();
    };
    $("cmp-a").addEventListener("change", pick);
    $("cmp-b").addEventListener("change", pick);
    if (wipe) bindWipe(); else bindSide();
  }
  cmpLayout();
}

/* Repositionne les images (au premier rendu et à chaque redimension). */
function cmpLayout() {
  const stage = $("cmp-stage");
  const W = stage.clientWidth, H = stage.clientHeight;
  if (!W || !H) return;
  if (CMP.mode === "film") {
    const ref = CMP.list[CMP.list.length - 1];
    stage.querySelectorAll(".cmp-img").forEach((el, i) => { el.style.transform = alignTransform(CMP.list[i], ref, W, H, false); });
    filmShow(CMP.idx, true);
    return;
  }
  const A = cmpGet(CMP.a), B = cmpGet(CMP.b);
  if (CMP.mode === "wipe") {
    const under = $("cmp-under"), over = $("cmp-over");
    under.innerHTML = ""; over.innerHTML = "";
    const ia = cmpImg(A), ib = cmpImg(B);
    ia.classList.add("on"); ib.classList.add("on");
    ia.style.transform = alignTransform(A, B, W, H, false);
    ib.style.transform = alignTransform(B, B, W, H, false);
    under.appendChild(ia); over.appendChild(ib);
    wipeAt(CMP.wipe);
  } else {
    const pa = $("cmp-pa"), pb = $("cmp-pb");
    const pw = pa.clientWidth, ph = pa.clientHeight;
    pa.querySelectorAll("img").forEach((x) => x.remove());
    pb.querySelectorAll("img").forEach((x) => x.remove());
    CMP.view = { k: 1, ox: 0, oy: 0 };
    sideView(CMP.view);
    const ia = cmpImg(A), ib = cmpImg(B);
    ia.classList.add("on"); ib.classList.add("on");
    ia.style.transform = alignTransform(A, B, pw, ph, true);
    ib.style.transform = alignTransform(B, B, pw, ph, true);
    pa.firstElementChild.appendChild(ia); pb.firstElementChild.appendChild(ib);
  }
  const wa = bodyweightOn(A.date), wb = bodyweightOn(B.date);
  $("cmp-wa").textContent = wa ? `${fmt(wa)} lb` : "";
  $("cmp-wb").textContent = wb ? `${fmt(wb)} lb` : "";
  const delta = weightDelta(A.date, B.date);
  $("cmp-gap").innerHTML = A.id === B.id
    ? "Même photo"
    : `<b>${A.date === B.date ? "Même jour" : `${esc(spanLabel(A.date, B.date))} plus tard`}</b>${delta ? `<span>${esc(delta)}</span>` : ""}`;
}

/* ── Défilement : le doigt glisse dans le temps ── */
let thumbS = null;
function filmTrackW() { const t = $("cmp-scrub"); return t ? t.clientWidth - 24 : 0; }
function filmShow(i, snapThumb) {
  const n = CMP.list.length;
  CMP.idx = Math.max(0, Math.min(n - 1, i));
  $("cmp-stage").querySelectorAll(".cmp-img").forEach((el, k) => el.classList.toggle("on", k === CMP.idx));
  const p = CMP.list[CMP.idx], first = CMP.list[0];
  $("cmp-date").textContent = photoDate(p.date);
  const w = bodyweightOn(p.date);
  const bits = [];
  if (w) bits.push(`${fmt(w)} lb`);
  if (CMP.idx === 0) bits.push("Première photo");
  else {
    bits.push(p.date === first.date ? "même jour que la 1re" : `${spanLabel(first.date, p.date)} après la 1re`);
    const d = weightDelta(first.date, p.date);
    if (d) bits.push(d);
  }
  bits.push(`${CMP.idx + 1}/${n}`);
  $("cmp-sub").textContent = bits.join(" · ");
  if (snapThumb && thumbS) thumbS.to(n > 1 ? (CMP.idx / (n - 1)) * filmTrackW() : 0, { damping: 1, response: 0.3 });
}
function bindFilm() {
  const on = { signal: CMP.ac.signal };
  const thumb = $("cmp-thumb"), scrub = $("cmp-scrub"), stage = $("cmp-stage");
  const n = CMP.list.length;
  thumbS = new Spring(0, { response: 0.3, damping: 1, restDelta: 0.3,
    onUpdate: (x) => { thumb.style.transform = `translate3d(${x}px,0,0)`; } });
  thumbS.hold(n > 1 ? (CMP.idx / (n - 1)) * filmTrackW() : 0);

  const seek = (x) => {
    const W = filmTrackW();
    const cx = Math.max(0, Math.min(W, x));
    thumbS.hold(cx);
    const i = n > 1 ? Math.round((cx / W) * (n - 1)) : 0;
    if (i !== CMP.idx) { filmShow(i, false); buzz(4); }
  };
  /* Sur la piste, le pouce saute sous le doigt ; sur la photo, le
     glissé est relatif (toute la largeur = toute la série). */
  let g = null;
  scrub.addEventListener("pointerdown", (e) => {
    cmpStop();
    g = { id: e.pointerId, el: scrub };
    capture(scrub, e.pointerId);
    seek(e.clientX - scrub.getBoundingClientRect().left - 12);
  }, on);
  stage.addEventListener("pointerdown", (e) => {
    if (CMP.mode !== "film") return;
    cmpStop();
    g = { id: e.pointerId, el: stage, x0: e.clientX, from: thumbS.x, armed: false };
    capture(stage, e.pointerId);
  }, on);
  const mv = (e) => {
    if (!g || e.pointerId !== g.id) return;
    if (g.el === scrub) { seek(e.clientX - scrub.getBoundingClientRect().left - 12); return; }
    const dx = e.clientX - g.x0;
    if (!g.armed && Math.abs(dx) < 6) return;
    g.armed = true;
    seek(g.from + dx * (filmTrackW() / Math.max(1, stage.clientWidth)));
  };
  const up = (e) => {
    if (!g || e.pointerId !== g.id) return;
    uncapture(g.el, e.pointerId);
    g = null;
    filmShow(CMP.idx, true);
  };
  [scrub, stage].forEach((el) => {
    el.addEventListener("pointermove", mv, on);
    el.addEventListener("pointerup", up, on);
    el.addEventListener("pointercancel", up, on);
  });

  $("cmp-play").addEventListener("click", () => {
    if (CMP.timer) { cmpStop(); return; }
    const f = stage.querySelector(".cmp-frame");
    f.classList.add("playing");
    $("cmp-play").innerHTML = PAUSE_IC;
    if (CMP.idx >= n - 1) filmShow(0, true);
    CMP.timer = setInterval(() => {
      if (CMP.idx >= n - 1) { cmpStop(); return; }
      filmShow(CMP.idx + 1, true);
    }, 750);
  }, on);
}

/* ── Curseur : la barre suit le doigt 1:1 ── */
let wipeS = null;
function wipeAt(v) {
  CMP.wipe = Math.max(0, Math.min(1, v));
  const W = $("cmp-stage").clientWidth, x = CMP.wipe * W;
  $("cmp-over").style.clipPath = `inset(0 0 0 ${x}px)`;
  $("cmp-div").style.transform = `translate3d(${x}px,0,0)`;
}
function bindWipe() {
  const on = { signal: CMP.ac.signal };
  const stage = $("cmp-stage");
  wipeS = new Spring(CMP.wipe, { response: 0.32, damping: 1, restDelta: 0.001, onUpdate: wipeAt });
  let g = null;
  stage.addEventListener("pointerdown", (e) => {
    if (CMP.mode !== "wipe") return;
    g = { id: e.pointerId, x0: e.clientX, from: wipeS.x, moved: false };
    capture(stage, e.pointerId);
  }, on);
  stage.addEventListener("pointermove", (e) => {
    if (!g || e.pointerId !== g.id) return;
    const dx = e.clientX - g.x0;
    if (!g.moved && Math.abs(dx) < 4) return;
    g.moved = true;
    wipeS.hold(Math.max(0, Math.min(1, g.from + dx / stage.clientWidth)));
  }, on);
  const up = (e) => {
    if (!g || e.pointerId !== g.id) return;
    uncapture(stage, e.pointerId);
    /* Un simple toucher envoie la barre à cet endroit. */
    if (!g.moved) wipeS.to((e.clientX - stage.getBoundingClientRect().left) / stage.clientWidth);
    g = null;
  };
  stage.addEventListener("pointerup", up, on);
  stage.addEventListener("pointercancel", up, on);
}

/* ── Côte à côte : pincer / glisser zoome les deux photos ensemble ── */
function sideView(v) {
  $("cmp-stage").querySelectorAll(".cmp-zoom").forEach((z) => {
    z.style.transform = `translate3d(${v.ox}px,${v.oy}px,0) scale(${v.k})`;
  });
}
function bindSide() {
  const on = { signal: CMP.ac.signal };
  const host = $("cmp-stage").querySelector(".cmp-sides");
  const pane = () => $("cmp-pa");
  const ptrs = new Map();
  let g = null, lastTap = 0, anim = null;
  const fit = (v) => {
    const W = pane().clientWidth, H = pane().clientHeight;
    v.k = Math.max(1, Math.min(5, v.k));
    v.ox = Math.max(W * (1 - v.k), Math.min(0, v.ox));
    v.oy = Math.max(H * (1 - v.k), Math.min(0, v.oy));
    return v;
  };
  /* Un point de l'écran → coordonnées dans SA vitre (les deux vitres
     partagent la même vue, donc la même géométrie). */
  const local = (x, y) => {
    const r = host.getBoundingClientRect(), W = pane().clientWidth + 2;
    let lx = x - r.left;
    if (lx > W) lx -= W;
    return [lx, y - r.top];
  };
  const animTo = (to) => {
    const from = { ...CMP.view };
    if (anim) anim.hold(0);
    anim = new Spring(0, { response: 0.36, damping: 1, restDelta: 0.002, onUpdate: (t) => {
      CMP.view = { k: from.k + (to.k - from.k) * t, ox: from.ox + (to.ox - from.ox) * t, oy: from.oy + (to.oy - from.oy) * t };
      sideView(CMP.view);
    } });
    anim.to(1);
  };
  const start = () => {
    const ps = [...ptrs.values()];
    const v = { ...CMP.view };
    if (ps.length >= 2) {
      const m = local((ps[0][0] + ps[1][0]) / 2, (ps[0][1] + ps[1][1]) / 2);
      g = { pinch: true, v, d0: Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]) || 1, c: [(m[0] - v.ox) / v.k, (m[1] - v.oy) / v.k] };
    } else if (ps.length === 1) {
      g = { pinch: false, v, p0: ps[0] };
    } else g = null;
  };
  host.addEventListener("pointerdown", (e) => {
    if (anim) { anim.hold(anim.x); }
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    capture(host, e.pointerId);
    start();
  }, on);
  host.addEventListener("pointermove", (e) => {
    if (!ptrs.has(e.pointerId) || !g) return;
    ptrs.set(e.pointerId, [e.clientX, e.clientY]);
    const ps = [...ptrs.values()];
    if (g.pinch && ps.length >= 2) {
      const d = Math.hypot(ps[0][0] - ps[1][0], ps[0][1] - ps[1][1]);
      const m = local((ps[0][0] + ps[1][0]) / 2, (ps[0][1] + ps[1][1]) / 2);
      const k = Math.max(0.8, Math.min(6, g.v.k * d / g.d0));
      CMP.view = { k, ox: m[0] - g.c[0] * k, oy: m[1] - g.c[1] * k };
    } else if (!g.pinch && CMP.view.k > 1) {
      g.moved = true;
      const v = fit({ k: g.v.k, ox: g.v.ox + ps[0][0] - g.p0[0], oy: g.v.oy + ps[0][1] - g.p0[1] });
      CMP.view = v;
    } else return;
    sideView(CMP.view);
  }, on);
  const up = (e) => {
    if (!ptrs.has(e.pointerId)) return;
    const wasPinch = g && g.pinch, p0 = g && g.p0, moved = g && g.moved;
    ptrs.delete(e.pointerId);
    uncapture(host, e.pointerId);
    if (ptrs.size) { start(); return; }
    g = null;
    /* Double toucher : zoom ×2,5 sur ce point, ou retour. */
    if (!wasPinch && !moved && p0 && Math.hypot(e.clientX - p0[0], e.clientY - p0[1]) < 10) {
      const now = e.timeStamp;
      if (now - lastTap < 320) {
        lastTap = 0;
        if (CMP.view.k > 1.05) animTo({ k: 1, ox: 0, oy: 0 });
        else {
          const [lx, ly] = local(e.clientX, e.clientY), k = 2.5;
          animTo(fit({ k, ox: lx - lx * k, oy: ly - ly * k }));
        }
        buzz(6);
        return;
      }
      lastTap = now;
    }
    /* Au relâché, la vue revient dans ses bornes en douceur. */
    const target = fit({ ...CMP.view });
    if (target.k !== CMP.view.k || target.ox !== CMP.view.ox || target.oy !== CMP.view.oy) animTo(target);
  };
  host.addEventListener("pointerup", up, on);
  host.addEventListener("pointercancel", up, on);
}

/* Commandes fixes de la visionneuse, branchées une seule fois. */
(function initCompare() {
  $("cmp-close").addEventListener("click", () => { cmpStop(); pvHide($("compare")); });
  $("cmp-mode").addEventListener("click", (e) => {
    const b = e.target.closest("[data-cmp]");
    if (!b || b.dataset.cmp === CMP.mode) return;
    CMP.mode = b.dataset.cmp;
    $("cmp-mode").querySelectorAll("button").forEach((x) => x.classList.toggle("on", x === b));
    buzz(6);
    cmpRender();
  });
  $("cmp-poses").addEventListener("click", (e) => {
    const b = e.target.closest("[data-pose]");
    if (!b || b.dataset.pose === CMP.pose) return;
    cmpPose(b.dataset.pose);
    buzz(6);
    cmpRender();
  });
})();
