/* ============================================================
   rest.js — minuterie de repos et repère de l'heure

   Valider une série lance un compte à rebours, posé au-dessus du
   bouton : 2 min sur un gros mouvement, 90 s sur un accessoire ou
   après un tour de superset (rien entre A1 et A2), 45 s en
   mobilité. « +30 s » et « Passer » l'ajustent.

   La fin du repos doit le trouver même téléphone barré. Une PWA
   iPhone est gelée dès qu'on quitte l'écran : aucun minuteur local
   ne peut sonner. Alors, à chaque pause, l'app confie l'heure de
   fin au Worker `workouts-repos` (dossier worker/), qui envoie la
   notif Web Push à la seconde. Sans notifs acceptées, on retombe
   sur un bip quand l'app est à l'écran.

   Le repère de l'heure, lui, compare le temps écoulé au maximum
   d'une heure et projette la fin d'après le rythme réel.
   ============================================================ */

const REST_API = "https://workouts-repos.emilerioux-matchs.workers.dev";
const VAPID_PUBLIC = "BHFORYs3olMOUT5xVn6JvO1kedBGW2HGiceU-6cTUIw-T9YwNZ9aZRymVAQ9CvxdT8DojDhrZ7dXte8xeSM8EZg";
const SESSION_MAX = 60 * 60 * 1000;

const R = {
  end: 0, total: 0, next: "",
  tick: 0, doneTimer: 0,
  sub: null, pushed: false,
  ac: null,
  warned: false,
};

/* Gros mouvements polyarticulaires : 2 min. Le reste : 90 s. */
const BIG_LIFT = /bench|press|squat|deadlift|\brdl\b|\brow\b|pull.?ups?|chin.?ups?|pulldown|tirage|lunge|fente|\bdips?\b|t.?bar/;

function restFor(ex, superset) {
  if (/mobilit/i.test((S.program && S.program.name) || "")) return 45;
  if (superset) return 90;
  return BIG_LIFT.test(deaccent(ex.name || "")) ? 120 : 90;
}

/* ── Notifs ─────────────────────────────────────────────────── */
const pushReady = () => "PushManager" in window && "Notification" in window
  && "serviceWorker" in navigator && !!navigator.serviceWorker.controller;

function b64uBytes(s) {
  const t = atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4));
  return Uint8Array.from(t, (c) => c.charCodeAt(0));
}

async function loadSub() {
  if (!pushReady() || Notification.permission !== "granted") return null;
  try {
    const reg = await navigator.serviceWorker.ready;
    R.sub = await reg.pushManager.getSubscription()
      || await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64uBytes(VAPID_PUBLIC) });
  } catch (_) { R.sub = null; }
  return R.sub;
}

/* Au toucher de la cloche : la demande doit venir d'un geste. */
async function enablePush() {
  if (!pushReady()) {
    toast("Ouvre l'app depuis son icône d'écran d'accueil pour les notifs");
    return;
  }
  let p = Notification.permission;
  if (p === "default") { try { p = await Notification.requestPermission(); } catch (_) {} }
  if (p !== "granted") {
    toast("Notifs refusées : Réglages iPhone → Notifications → Workouts");
    paintBell();
    return;
  }
  if (await loadSub()) {
    toast("Alerte activée — même téléphone barré");
    if (R.end > Date.now()) schedulePush();
  } else toast("Impossible d'activer les notifs pour l'instant");
  paintBell();
}

function post(path, body) {
  return fetch(REST_API + path, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body), keepalive: true,
  }).then((r) => r.ok).catch(() => false);
}

function schedulePush() {
  if (!R.sub) return;
  R.pushed = true;
  post("/api/rest", {
    sub: R.sub.toJSON(), at: R.end,
    title: "Pause finie 💪",
    body: R.next ? `On y retourne : ${R.next}` : "On y retourne !",
  });
}
function cancelPush() {
  if (!R.sub || !R.pushed) return;
  R.pushed = false;
  post("/api/rest/cancel", { sub: R.sub.toJSON() });
}

/* ── Son (quand l'app est à l'écran, sans notifs) ──────────── */
/* iOS ne laisse jouer un son qu'après un geste : on « réveille »
   l'audio au toucher de Valider. */
function unlockAudio() {
  try {
    if (navigator.audioSession) navigator.audioSession.type = "ambient";   // n'arrête pas ta musique
    R.ac = R.ac || new (window.AudioContext || window.webkitAudioContext)();
    if (R.ac.state === "suspended") R.ac.resume();
  } catch (_) {}
}
function chime() {
  const ac = R.ac;
  if (!ac) return;
  const t0 = ac.currentTime + 0.02;
  [[880, 0], [1320, 0.16]].forEach(([f, d]) => {
    const o = ac.createOscillator(), g = ac.createGain();
    o.type = "sine"; o.frequency.value = f;
    g.gain.setValueAtTime(0.0001, t0 + d);
    g.gain.exponentialRampToValueAtTime(0.35, t0 + d + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + d + 0.32);
    o.connect(g).connect(ac.destination);
    o.start(t0 + d); o.stop(t0 + d + 0.35);
  });
}

/* ── La pastille ────────────────────────────────────────────── */
const restS = new Spring(0, { response: 0.4, damping: 1, restDelta: 0.003, onUpdate: (v) => {
  const el = sEl("rest");
  el.style.transform = `translate3d(0,${(1 - v) * 14}px,0) scale(${0.96 + 0.04 * v})`;
  el.style.opacity = String(v);
}, onRest: () => { if (restS.t === 0) sEl("rest").hidden = true; } });

function showRest() {
  const el = sEl("rest");
  if (el.hidden) { el.hidden = false; restS.hold(0); }
  restS.to(1, { damping: 1, response: 0.4 });
}
function hideRest() { restS.to(0, { damping: 1, response: 0.32 }); }

function paintBell() {
  const show = "Notification" in window && "PushManager" in window
    && Notification.permission === "default" && !R.sub;
  sEl("rest-bell").hidden = !show;
}

function paintRest() {
  const left = R.end - Date.now();
  if (left <= 0) { finishRest(); return; }
  sEl("rest-time").textContent = mmss(left + 999);
  sEl("rest-fill").style.transform = `scaleX(${Math.max(0, left / R.total)})`;
}

/* Appelée par commitSet, une fois la série écrite. */
function maybeRest(b, cell) {
  const ex = S.exercises[cell.i], blk = S.blocks[b];
  if (ex.kind === "cardio" || allDone()) { stopRest(); return; }
  const now = activeCell(b);
  /* Superset : pas de repos entre A1 et A2, seulement à la fin du tour. */
  if (blk.superset && now && now.k !== 0) { stopRest(); return; }

  let next = "";
  if (now) next = `${S.exercises[now.i].name} · série ${now.r + 1}`;
  else {
    const nb = S.blocks[nextIncomplete()];
    if (nb) next = S.exercises[nb.members[0]].name;
  }
  startRest(restFor(ex, blk.superset) * 1000, next);
}

function startRest(ms, next, total = ms) {
  clearTimeout(R.doneTimer);
  R.total = total; R.end = Date.now() + ms; R.next = next;
  sEl("rest").classList.remove("over");
  sEl("rest-kicker").textContent = "Repos";
  sEl("rest-next").textContent = next ? `Ensuite : ${next}` : "";
  paintBell();
  paintRest();
  showRest();
  clearInterval(R.tick);
  R.tick = setInterval(paintRest, 250);
  schedulePush();
  saveLive();
}

function addRest(ms) {
  if (!(R.end > Date.now())) return;
  R.end += ms; R.total += ms;
  paintRest();
  pop(sEl("rest-time"), 1.08, 0.6);
  schedulePush();               // remplace la notif d'avant
  saveLive();
}

function stopRest() {
  clearInterval(R.tick); clearTimeout(R.doneTimer);
  if (R.end) cancelPush();
  R.end = 0;
  if (!sEl("rest").hidden) hideRest();
}

function finishRest() {
  clearInterval(R.tick);
  R.end = 0;
  const el = sEl("rest");
  sEl("rest-time").textContent = "0:00";
  sEl("rest-fill").style.transform = "scaleX(0)";
  sEl("rest-kicker").textContent = "C'est reparti !";
  el.classList.add("over");
  pop(el, 1.04, 0.7);
  /* La notif fait le bruit ; sans elle, le bip prend le relais. */
  if (!R.pushed && document.visibilityState === "visible") chime();
  R.pushed = false;
  buzz([20, 60, 20]);
  saveLive();
  R.doneTimer = setTimeout(hideRest, 2600);
}

/* Séance reprise : le repos continue où il en était. */
function resumeRest(d) {
  if (!d || !(d.end > Date.now())) return;
  const left = d.end - Date.now();
  startRest(left, d.next || "", Math.max(left, d.total || 0));
}
const restSnapshot = () => (R.end > Date.now() ? { end: R.end, total: R.total, next: R.next } : null);

/* ── Repère de l'heure ─────────────────────────────────────── */
function fmtMin(ms) {
  const m = Math.round(ms / 60000);
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
}

/* Fin estimée : temps écoulé + séries restantes au rythme actuel
   (à partir de 3 séries, avant c'est du bruit). */
function paintClock() {
  const el = sEl("clock"), eta = sEl("eta");
  const spent = Date.now() - S.startedAt;
  el.textContent = mmss(spent);
  el.classList.toggle("late", spent > SESSION_MAX);

  const done = doneSets(), total = totalSets();
  if (done < 3 || done >= total) { eta.hidden = true; return; }
  const est = spent + (spent / done) * (total - done);
  eta.hidden = false;
  eta.textContent = `fin ≈ ${fmtMin(est)}`;
  const over = est > SESSION_MAX + 2 * 60000;
  eta.classList.toggle("late", over);
  if (over && !R.warned && done >= 4) {
    R.warned = true;
    toast(`À ce rythme : ${fmtMin(est)}. Raccourcis les repos ou passe un accessoire (⋯)`);
  }
}

function initRest() {
  sEl("rest-plus").addEventListener("click", () => addRest(30000));
  sEl("rest-skip").addEventListener("click", () => { stopRest(); saveLive(); });
  sEl("rest-bell").addEventListener("click", enablePush);
  sEl("commit").addEventListener("pointerdown", unlockAudio);
  loadSub().then(paintBell);
  /* Revenir dans l'app après la fin : la pastille se met à jour. */
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && R.end) paintRest();
  });
}
