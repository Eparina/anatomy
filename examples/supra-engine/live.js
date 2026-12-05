const DATA = __DATA__;
const follow = null;
const stage = document.querySelector(".se-stage");
const readout = document.querySelector("[data-readout]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const M = DATA.model;
// state
let turn = M.rest.turn; // display stand angle, degrees
let turnTarget = turn;
let crank = 0; // crank angle, degrees, unbounded
let rpm = 600; // shown speed
let rpmTarget = 600;
const explode = { x: 0, v: 0, target: 0 };
let touring = !still.matches;
let idle = 0;
let frame = 0;
let last = 0;
let visible = false;
let drawn = null;
// the crank is drawn at a tenth of its real speed: 600 rpm turns it once a second on screen
const SLOW = 0.1;
const firingAt = (a) => {
  const c = ((a % 720) + 720) % 720;
  let best = 0;
  for (let i = 0; i < 6; i++) if ((((c - M.fireAt[i]) % 720) + 720) % 720 < 120) best = i;
  return best + 1;
};
const show = () => {
  const c = ((crank % 720) + 720) % 720;
  const state = explode.target > 0.5 ? (explode.x > 0.98 ? "esploso" : "si apre") : explode.x > 0.02 ? "si chiude" : `scoppio cil. ${firingAt(crank)}`;
  const text = `${Math.round(rpm)} giri/min · ${Math.round(c)}° · ${state}`;
  if (readout.textContent !== text) readout.textContent = text;
  stage.setAttribute("aria-valuenow", String(Math.round(((turn % 360) + 360) % 360)));
  stage.setAttribute("aria-valuetext", `supporto a ${Math.round(((turn % 360) + 360) % 360)} gradi, ${Math.round(rpm)} giri al minuto, ${explode.target > 0.5 ? "esploso" : "montato"}`);
};
const hold = () => {
  touring = false;
  clearTimeout(idle);
  idle = setTimeout(() => {
    touring = !still.matches;
    run();
  }, 5000);
};
let own = false;
const controller = TURN.mount(stage, DATA.turn, {
  follow,
  onHold: () => {
    touring = false;
    clearTimeout(idle);
  },
  onFrame: (turned) => {
    if (own) return;
    const v = turned.values;
    if (typeof v.engine === "number") turn = turnTarget = v.engine;
    if (typeof v.crank === "number") crank = v.crank;
    if (typeof v.explode === "number") explode.x = explode.target = v.explode;
  },
});
let fired = 0;
const mark = () => {
  const n = explode.x > 0.02 ? 0 : firingAt(crank);
  if (n === fired) return;
  for (const name of [`piston.${fired}`, `coil.${fired}`]) stage.querySelector(`[data-name="${name}"]`)?.removeAttribute("data-fire");
  fired = n;
  if (n) for (const name of [`piston.${n}`, `coil.${n}`]) stage.querySelector(`[data-name="${name}"]`)?.setAttribute("data-fire", "");
};
// adaptive half rate: when a render costs more than 14 ms, draw every other frame (motion stays time-based)
let cost = 8;
let half = false;
let skip = false;
const draw = () => {
  mark();
  own = true;
  const t0 = performance.now();
  controller.set({ engine: turn, crank, explode: explode.x });
  cost += (performance.now() - t0 - cost) * 0.1;
  half = cost > 14 ? true : cost < 9 ? false : half;
  own = false;
  drawn = { turn, crank, e: explode.x };
  show();
};
// a critically damped spring for the explode
const spring = (s, dt, w) => {
  const a = -w * w * (s.x - s.target) - 2 * w * s.v;
  s.v += a * dt;
  s.x += s.v * dt;
  if (Math.abs(s.x - s.target) < 1e-4 && Math.abs(s.v) < 1e-4) {
    s.x = s.target;
    s.v = 0;
  }
};
let tourClock = 0;
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
  last = now;
  const calm = still.matches;
  if (touring && !calm) {
    tourClock += dt;
    turnTarget += 9 * dt;
    // every 14 s the tour opens the engine, holds it apart, then closes it
    const phase = tourClock % 14;
    explode.target = phase > 7 && phase < 12.5 ? 1 : 0;
  }
  rpm += (rpmTarget - rpm) * (1 - Math.exp(-dt / 0.6));
  if (!calm) crank += rpm * 6 * SLOW * dt;
  turn = calm ? turnTarget : turn + (turnTarget - turn) * (1 - Math.exp(-dt / 0.15));
  if (Math.abs(turnTarget - turn) < 1e-3) turn = turnTarget;
  if (calm) {
    explode.x = explode.target;
    explode.v = 0;
  } else spring(explode, dt, 4.2);
  const moved = !drawn || drawn.turn !== turn || drawn.crank !== crank || drawn.e !== explode.x;
  skip = half && !skip;
  if (moved && !skip) draw();
  const settled = calm && turn === turnTarget && explode.x === explode.target && !(moved && skip);
  frame = visible && !settled ? requestAnimationFrame(tick) : 0;
}
const run = () => {
  if (!frame && visible) {
    last = 0;
    frame = requestAnimationFrame(tick);
  }
};
new IntersectionObserver(
  (entries) => {
    visible = entries[entries.length - 1].isIntersecting;
    if (visible) run();
    else if (frame) {
      cancelAnimationFrame(frame);
      frame = 0;
    }
  },
  { rootMargin: "120px 0px" },
).observe(stage);
const toggle = () => {
  explode.target = explode.target > 0.5 ? 0 : 1;
  hold();
  run();
};
let drag = null;
stage.addEventListener("pointerdown", (event) => {
  hold();
  drag = { from: controller.angleAt(event.clientX, event.clientY, -60, "engine"), base: turnTarget, id: event.pointerId, captured: false, x: event.clientX, y: event.clientY };
});
stage.addEventListener("pointermove", (event) => {
  if (!drag || event.pointerId !== drag.id) return;
  const now = controller.angleAt(event.clientX, event.clientY, -60, "engine");
  const delta = now - drag.from;
  if (!drag.captured && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6) {
    drag.captured = true;
    stage.setPointerCapture(event.pointerId);
    stage.setAttribute("data-drag", "");
  }
  if (!drag.captured) return;
  hold();
  turnTarget = drag.base + delta;
  run();
});
const release = (event) => {
  if (!drag || event.pointerId !== drag.id) return;
  const tap = !drag.captured;
  drag = null;
  stage.removeAttribute("data-drag");
  try {
    stage.releasePointerCapture(event.pointerId);
  } catch {}
  if (tap && event.type === "pointerup") toggle();
};
stage.addEventListener("pointerup", release);
stage.addEventListener("pointercancel", release);
stage.addEventListener("keydown", (event) => {
  const key = event.key;
  if (key === "e" || key === "E" || key === " " || key === "Enter") {
    event.preventDefault();
    toggle();
    return;
  }
  if (key === "ArrowUp" || key === "ArrowDown") {
    event.preventDefault();
    rpmTarget = Math.max(0, Math.min(1200, rpmTarget + (key === "ArrowUp" ? 200 : -200)));
    hold();
    if (still.matches) crank += key === "ArrowUp" ? 30 : -30;
    run();
    return;
  }
  if (key === "ArrowLeft" || key === "ArrowRight") {
    event.preventDefault();
    turnTarget += (key === "ArrowLeft" ? 1 : -1) * (event.shiftKey ? 45 : 15);
    hold();
    run();
  }
});
if (still.matches) touring = false;
draw();
