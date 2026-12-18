// The engine's numbers and kinematics. One pure module drives the geometry, the motion and the readout.
// Units: millimetres / 4 (so the 86 mm bore is 21.5 units).
export const MM = 0.25;
export const BORE = 86 * MM; // 86 mm
export const STROKE = 86 * MM; // 86 mm
export const CR = STROKE / 2; // crank radius
export const ROD = 142 * MM; // centre-to-centre rod length, 142 mm
export const PITCH = 96 * MM; // bore spacing, 96 mm
export const CYL = Array.from({ length: 6 }, (_, i) => (i - 2.5) * PITCH);
export const FIRING = [1, 5, 3, 6, 2, 4];
// crank angle (0…720°) at which each cylinder reaches firing TDC
export const FIRE_AT = [0, 1, 2, 3, 4, 5].map((i) => FIRING.indexOf(i + 1) * 120);
// throw angle at rest: TDC of cylinder i comes when crank + throw ≡ 0 (mod 360)
export const THROW = FIRE_AT.map((f) => ((((-f % 360) + 360) % 360) * Math.PI) / 180);
export const ROD_W = 5;
export const CHEEK_T = 3;
export const BIG_R = 5.2;
export const SMALL_R = 3.2;
export const JOURNAL_R = 4.6;
export const PIN_DROP = 3.6; // piston skirt bottom above the wrist pin
export const PISTON_H = 9;
export const ROD_SWING = 36;
export const pinZ = (t) => CR * Math.cos(t) + Math.sqrt(ROD * ROD - CR * CR * Math.sin(t) ** 2);
export const CREST = pinZ(0) + PIN_DROP + PISTON_H; // piston crown at TDC
export const PIN_Z0 = pinZ(0);
export const DECK = Math.ceil(CREST * 10) / 10 + 0.2;
export const HEAD_TOP = DECK + 0.6 + 16;
export const CAM_Y = 7;
export const CAM_BASE = 3.4;
export const CAM_LIFT = 3.6;
export const CAM_NOSE = CAM_LIFT + 1.6;
export const CAM_SHAFT_R = 2;
export const CAM_Z = HEAD_TOP + CAM_NOSE + 0.5;
export const CAM_PULLEY_R = 6.6;
export const EXPLODE = { damper: 12, belt: 6.7, cover: 20, head: 24, boost: 26, exlow: 16, intake: 30, exhaust: 30, pan: 18 };
// timing belt: toothed crank pulley (half the cam pulley, so the cams turn at half speed) and two idlers
export const CRANK_PULLEY_R = CAM_PULLEY_R / 2 + 0.3;
export const IDLER_R = 2.8;
export const IDLERS = [{ name: "idler.t", y: 9.4, z: 30 }, { name: "idler.i", y: -9.5, z: 44 }];
// valve timing: the lobe nose points straight down at peak lift
const D = Math.PI / 180;
export const camPhase = (i, side) => {
  const peak = FIRE_AT[i] + (side === "in" ? 470 : 250); // crank angle of peak lift
  return (180 - peak / 2) * D;
};

// The figure's controls are engine (turn, degrees), crank (degrees, unbounded) and explode (0…1).
export function follow(values) {
  const D = Math.PI / 180;
  const CR = 10.75;
  const ROD = 35.5;
  const THROW = [0, 4.1887902047863905, 2.0943951023931953, 2.0943951023931953, 4.1887902047863905, 0];
  const pinZ = (t) => CR * Math.cos(t) + Math.sqrt(ROD * ROD - CR * CR * Math.sin(t) ** 2);
  const lean = (t) => Math.asin((CR * Math.sin(t)) / ROD);
  const crank = values.crank ?? 0;
  const e = Math.min(1, Math.max(0, values.explode ?? 0));
  const ramp = (a, b) => {
    const x = Math.min(1, Math.max(0, (e - a) / (b - a)));
    return x * x * (3 - 2 * x);
  };
  const out = { engine: values.engine ?? 0, crank: ((crank % 360) + 360) % 360, "cam.in": ((((crank / 2) % 360) + 360) % 360), "cam.ex": ((((crank / 2) % 360) + 360) % 360) };
  for (let i = 0; i < 6; i++) {
    const t0 = THROW[i];
    const t = t0 + crank * D;
    out[`piston${i + 1}`] = pinZ(t) - pinZ(t0);
    out[`rod${i + 1}`] = (lean(t0) - lean(t)) / D;
  }
  // the idlers are driven by the belt: they turn crank-pulley radius / idler radius times as fast
  const idle = ((((crank * 3.6) / 2.8) % 360) + 360) % 360;
  out["idler.t"] = idle;
  out["idler.i"] = idle;
  out.damper = 12 * ramp(0, 0.15);
  out.belt = 6.7 * ramp(0.03, 0.2);
  out.cover = 20 * ramp(0, 0.35);
  out.head = 24 * ramp(0.2, 0.6);
  out.boost = 26 * ramp(0.3, 0.55);
  out.exlow = 16 * ramp(0.3, 0.55);
  out.intake = 30 * ramp(0.55, 0.9);
  out.exhaust = 30 * ramp(0.55, 0.9);
  out.pan = 18 * ramp(0.65, 1);
  return out;
}
export const followSource = () => `const follow = ${follow.toString()};`;

// What the readout says: which cylinder is in its power stroke at this crank angle.
export function firingAt(crank) {
  const a = ((crank % 720) + 720) % 720;
  let best = 0;
  for (let i = 0; i < 6; i++) {
    const since = (((a - FIRE_AT[i]) % 720) + 720) % 720;
    if (since < 120) best = i;
  }
  return best + 1;
}
export const DATA = { rest: { turn: 0 }, fireAt: FIRE_AT, firing: FIRING, bore: 86, stroke: 86, rod: 142, cc: Math.round(6 * Math.PI * 4.3 * 4.3 * 8.6) };
