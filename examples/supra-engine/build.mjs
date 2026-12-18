// An inline-six, twin-turbo, 24-valve DOHC engine of the 2JZ-GTE type, on a turning display stand.
// World units are millimetres / 4. The crank turns, the pistons and rods follow it exactly, the
// camshafts turn at half speed, and every assembly can slide apart into an exploded view.
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../kit/iso-kit.mjs";
import * as G from "../../kit/lathe.mjs";
import * as A from "../../kit/audit.mjs";
import { turning } from "../../kit/turn-build.mjs";
import * as TA from "../../kit/turn-audit.mjs";
import { turnScript } from "../../scripts/inline-kit.mjs";
import * as M from "./model.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const theme = argv.includes("--light") ? "light" : "dark";

const WIDTH = 680;
const HEIGHT = 560;
const AZIMUTH = 122;
const ELEVATION = 26;

const { CR, ROD, PITCH, CYL, THROW, PIN_Z0, CREST, PISTON_H, PIN_DROP, DECK } = M;
const BORE_R = M.BORE / 2;

// ---------- helpers ----------
const FR = (o, a, u) => {
  const axis = G.unit3(a);
  const uu = G.unit3(G.sub3(u, G.mul3(axis, G.dot3(u, axis))));
  return { o, a: axis, u: uu, v: G.cross3(axis, uu) };
};
const X = (x, y, z) => FR([x, y, z], [1, 0, 0], [0, 1, 0]); // axis along x, u = y, v = z
const Y = (x, y, z) => FR([x, y, z], [0, 1, 0], [0, 0, 1]); // axis along y, u = z, v = -x... (v = a × u)
const Z = (x, y) => FR([x, y, 0], [0, 0, 1], [1, 0, 0]);
const circle = (cx, cy, r, n = 20, from = 0, to = Math.PI * 2) => Array.from({ length: n }, (_, i) => [cx + r * Math.cos(from + ((to - from) * i) / (to === Math.PI * 2 ? n : n - 1)), cy + r * Math.sin(from + ((to - from) * i) / (to === Math.PI * 2 ? n : n - 1))]);
const hull2 = (points) => {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lower = [];
  for (const q of p) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], q) <= 1e-9) lower.pop();
    lower.push(q);
  }
  const upper = [];
  for (const q of [...p].reverse()) {
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], q) <= 1e-9) upper.pop();
    upper.push(q);
  }
  return [...lower.slice(0, -1), ...upper.slice(0, -1)];
};
const rect = (x0, y0, x1, y1) => [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];

// ---------- extents and camera ----------
const EX = M.EXPLODE;
const box = [];
for (let a = 0; a < 360; a += 10) for (const z of [-70, 144]) box.push([104 * Math.cos((a * Math.PI) / 180), 104 * Math.sin((a * Math.PI) / 180), z]);
export const P = k.fitProjection(box, WIDTH, HEIGHT, { pad: 18, azimuth: AZIMUTH, elevation: ELEVATION });
export const R = A.recorder(P);
export const T = turning(P, { recorder: R });

// ---------- groups ----------
const engine = T.group("engine", { turn: { pivot: [0, 0] } });
const crank = T.group("crank", { parent: engine, hinge: { point: [0, 0, 0], axis: [1, 0, 0], range: [0, 360] } });
const pistons = [];
const rods = [];
for (let i = 0; i < CYL.length; i++) {
  const zPin = M.pinZ(THROW[i]);
  pistons.push(T.group(`piston${i + 1}`, { parent: engine, slide: { direction: [0, 0, 1], travel: 2 * CR } }));
  rods.push(T.group(`rod${i + 1}`, { parent: pistons[i], hinge: { point: [CYL[i], 0, zPin], axis: [1, 0, 0], range: [-M.ROD_SWING, M.ROD_SWING] } }));
}
const head = T.group("head", { parent: engine, slide: { direction: [0, 0, 1], travel: EX.head } });
const camIn = T.group("cam.in", { parent: head, hinge: { point: [0, M.CAM_Y, M.CAM_Z], axis: [1, 0, 0], range: [0, 360] } });
const camEx = T.group("cam.ex", { parent: head, hinge: { point: [0, -M.CAM_Y, M.CAM_Z], axis: [1, 0, 0], range: [0, 360] } });
const cover = T.group("cover", { parent: head, slide: { direction: [0, 0, 1], travel: EX.cover } });
const intake = T.group("intake", { parent: head, slide: { direction: [0, 1, 0], travel: EX.intake } });
const exhaust = T.group("exhaust", { parent: head, slide: { direction: [0, -1, 0], travel: EX.exhaust } });
const exlow = T.group("exlow", { parent: engine, slide: { direction: [0, 0, -1], travel: EX.exlow } });
const boost = T.group("boost", { parent: head, slide: { direction: [0, 0, 1], travel: EX.boost } });
const pan = T.group("pan", { parent: engine, slide: { direction: [0, 0, -1], travel: EX.pan } });
const damper = T.group("damper", { parent: crank, slide: { direction: [-1, 0, 0], travel: EX.damper } });
const belt = T.group("belt", { parent: head, slide: { direction: [-1, 0, 0], travel: EX.belt } });
const idlers = M.IDLERS.map((d) => T.group(d.name, { parent: engine, hinge: { point: [0, d.y, d.z], axis: [1, 0, 0], range: [0, 360] } }));
const live = T.layer("engine");
T.stack(["back", "engine"]);

export const follow = M.follow;
export const poses = () => {
  const out = [];
  for (let a = 0; a < 360; a += 4) out.push(follow({ engine: 0, crank: a, explode: 0 }));
  for (let e = 0; e <= 1.0001; e += 0.05) for (let a = 0; a < 360; a += 30) out.push(follow({ engine: 0, crank: a, explode: e }));
  return out;
};

const E = { group: engine, layer: live };

// ---------- display stand (turns with the engine) ----------
const PLATTER_Z = -60;
T.round({ name: "stand.platter", ...E, F: Z(0, 0), s0: PLATTER_Z, s1: PLATTER_Z + 4, r: 72, tone: "mid", crease: "lo", material: "gunmetal", details: { seams: [PLATTER_Z + 1.4], bolts: [{ s: PLATTER_Z + 4, r: 68, count: 36, size: 0.5, tone: "lo" }] } });
for (const x of [-46, 46]) {
  for (const side of [-1, 1]) {
    const y = side * 24.5;
    T.round({ name: `stand.post.${x}.${side}`, ...E, F: Z(x, y), s0: PLATTER_Z + 6.2, s1: -16, r: 2.8, tone: "mid", material: "steel", details: { seams: [PLATTER_Z + 7] } });
    T.prism({ name: `stand.foot.${x}.${side}`, ...E, plan: { x: x - 6, y: y - 6, w: 12, d: 12, r: 1.5 }, z: PLATTER_Z + 4, h: 2.2, tone: "lo", bevel: 0.4, material: "gunmetal", details: { dots: [[x - 4, y - 4], [x + 4, y - 4], [x - 4, y + 4], [x + 4, y + 4]].map(([a, b]) => ({ at: [PLATTER_Z + 6.2, a, b], normal: [0, 0, 1], size: 0.45 })) } });
    // mount pad between post top and the crankcase wall
    T.prism({ name: `stand.mount.${x}.${side}`, ...E, plan: { x: x - 4.5, y: side > 0 ? 20.45 : -28.45, w: 9, d: 8, r: 1 }, z: -16, h: 6, tone: "mid", bevel: 0.4, material: "gunmetal", details: { seams: [-13] } });
  }
}

// ---------- block (static, a cutaway on the intake side) ----------
const XL = CYL[0] - PITCH / 2; // front face of the first bay
const XR = CYL[CYL.length - 1] + PITCH / 2;
const MAINS = [XL, ...CYL.slice(0, -1).map((x) => x + PITCH / 2), XR];
const WEB_T = 1.6;
const J_R = M.JOURNAL_R;
const CRANKCASE_Y = 18.4;
const BORE_WALL_Y = BORE_R + 0.6;
const WALL_T = 2;
const SKIRT_Z0 = -19;
const LEDGE_Z = 22;
const blockMat = { tone: "mid", crease: "lo", material: "gunmetal" };
for (const [j, x] of MAINS.entries()) {
  const end = j === 0 || j === MAINS.length - 1;
  const t = end ? 3.2 : WEB_T;
  const x0 = j === 0 ? x - t : j === MAINS.length - 1 ? x : x - t / 2;
  const x1 = x0 + t;
  // upper bulkhead: from the journal's top to the deck, between the walls
  T.prism({ name: `block.web.${j}`, ...E, F: X(x0, 0, 0), polygon: [[-BORE_WALL_Y, J_R + 0.05], [BORE_WALL_Y, J_R + 0.05], [BORE_WALL_Y, DECK], [-BORE_WALL_Y, DECK]], s0: 0, s1: t, ...blockMat, bevel: 0.3 });
  // main bearing cap under the journal
  T.prism({ name: `block.cap.${j}`, ...E, F: X(x0 - 0.4, 0, 0), polygon: [[-7.5, -J_R - 0.05], [7.5, -J_R - 0.05], [7.5, -J_R - 4.8], [-7.5, -J_R - 4.8]], s0: 0, s1: t + 0.8, tone: "mid", crease: "lo", material: "steel", bevel: 0.3, details: { dots: [[-5.6], [5.6]].map(([y]) => ({ at: [t / 2 + 0.4, y, -J_R - 4.8], normal: [0, 0, -1], size: 0.45 })) } });
  if (end) {
    // the end walls close the crankcase around the journal
    for (const side of [-1]) T.prism({ name: `block.endside.${j}.${side}`, ...E, F: X(x0, 0, 0), polygon: side > 0 ? [[BORE_WALL_Y, J_R + 0.05], [CRANKCASE_Y, J_R + 0.05], [CRANKCASE_Y, LEDGE_Z], [BORE_WALL_Y, LEDGE_Z]] : [[-CRANKCASE_Y, J_R + 0.05], [-BORE_WALL_Y, J_R + 0.05], [-BORE_WALL_Y, LEDGE_Z], [-CRANKCASE_Y, LEDGE_Z]], s0: 0, s1: t, ...blockMat, bevel: 0.3 });
  }
}
// side walls: the exhaust side is whole, the intake side is cut away above the crankcase
T.prism({ name: "block.wall.ex", ...E, F: X(XL - 3.2, 0, 0), polygon: [[-BORE_WALL_Y - WALL_T, LEDGE_Z + 2], [-BORE_WALL_Y, LEDGE_Z + 2], [-BORE_WALL_Y, DECK], [-BORE_WALL_Y - WALL_T, DECK]], s0: 0, s1: XR - XL + 6.4, ...blockMat, bevel: 0.4, details: { seams: [] } });
for (const side of [-1, 1]) {
  const y0 = side > 0 ? CRANKCASE_Y : -CRANKCASE_Y - WALL_T;
  // the intake side's crankcase wall is cut down to a low skirt so the crank shows
  const top = side > 0 ? SKIRT_Z0 + 7 : LEDGE_Z;
  T.prism({ name: `block.case.${side > 0 ? "in" : "ex"}`, ...E, F: X(XL - 3.2, 0, 0), polygon: [[y0, SKIRT_Z0], [y0 + WALL_T, SKIRT_Z0], [y0 + WALL_T, top], [y0, top]], s0: 0, s1: XR - XL + 6.4, ...blockMat, bevel: 0.4 });
  if (side > 0) continue;
  const l0 = side > 0 ? BORE_WALL_Y : -CRANKCASE_Y;
  T.prism({ name: `block.ledge.${side > 0 ? "in" : "ex"}`, ...E, F: X(XL - 3.2, 0, 0), polygon: [[l0, LEDGE_Z], [l0 + CRANKCASE_Y - BORE_WALL_Y, LEDGE_Z], [l0 + CRANKCASE_Y - BORE_WALL_Y, LEDGE_Z + 2], [l0, LEDGE_Z + 2]], s0: 0, s1: XR - XL + 6.4, ...blockMat, bevel: 0.3 });
}
// the deck rail on the cutaway side carries the head
T.prism({ name: "block.deckrail", ...E, F: X(XL - 3.2, 0, 0), polygon: [[BORE_WALL_Y, DECK - 4], [BORE_WALL_Y + WALL_T, DECK - 4], [BORE_WALL_Y + WALL_T, DECK], [BORE_WALL_Y, DECK]], s0: 0, s1: XR - XL + 6.4, ...blockMat, bevel: 0.3 });

{
  const yw = -CRANKCASE_Y - WALL_T;
  T.prism({ name: "block.filterboss", ...E, F: X(-65, 0, 0), polygon: [[yw - 3.2, 2], [yw, 2], [yw, 8], [yw - 3.2, 8]], s0: 0, s1: 10, ...blockMat, bevel: 0.3 });
  T.round({ name: "block.filter", ...E, F: Z(-60, yw - 5.4), s0: -9, s1: 1.95, r: 4.6, tone: "hi", crease: "lo", material: "copper", details: { seams: [-8, 0.6], ribs: { s0: -8, s1: 0.6, count: 36, seams: true, tone: "lo" } } });
}

// ---------- crankshaft ----------
const C = { group: crank, layer: live };
for (const j of MAINS.keys()) {
  const s0 = j === 0 ? XL - 3.6 : CYL[j - 1] + M.ROD_W / 2 + M.CHEEK_T;
  const s1 = j === MAINS.length - 1 ? XR + 3.6 : CYL[j] - M.ROD_W / 2 - M.CHEEK_T;
  T.round({ name: `crank.main.${j}`, ...C, F: X(0, 0, 0), s0, s1, r: J_R, tone: "hi", crease: "lo", material: "steel" });
}
for (let i = 0; i < CYL.length; i++) {
  const t = THROW[i];
  const ca = Math.cos(t);
  const sa = Math.sin(t);
  const rot = ([u, v]) => [u * ca - v * sa, u * sa + v * ca];
  // throw points along +v (z) at angle 0; the hinge turns about +x, so a throw at angle t sits at rot(t)
  const pin = [0, CR];
  const lobe = hull2([...circle(pin[0], pin[1], M.BIG_R + 1.2, 18), ...circle(0, 0, J_R + 1.6, 18), ...circle(0, -2, 11.6, 24, Math.PI * 1.1, Math.PI * 1.9)]).map(rot);
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? CYL[i] - M.ROD_W / 2 - M.CHEEK_T : CYL[i] + M.ROD_W / 2;
    T.prism({ name: `crank.cheek.${i + 1}.${side > 0 ? "b" : "a"}`, ...C, F: X(x0, 0, 0), polygon: lobe, s0: 0, s1: M.CHEEK_T, tone: "hi", crease: "lo", material: "steel", bevel: 0.35 });
  }
}
// front snout and damper pulley, rear flange and flywheel
const SNOUT = [XL - 3.6 - 9, XL - 3.6];
// timing belt plane, shared by the crank pulley, both cam pulleys and the idlers
const BELT = { x0: XL - 9.6, x1: XL - 5.6 };
T.round({ name: "crank.snout", ...C, F: X(0, 0, 0), s0: BELT.x1, s1: SNOUT[1], r: 3.2, tone: "hi", material: "steel" });
T.round({ name: "crank.timing", ...C, F: X(0, 0, 0), s0: BELT.x0, s1: BELT.x1, r: M.CRANK_PULLEY_R, tone: "mid", crease: "lo", material: "gunmetal", details: { ribs: { s0: BELT.x0 + 0.4, s1: BELT.x1 - 0.4, count: 24, seams: true, tone: "lo" } } });
T.round({ name: "crank.snout.front", ...C, F: X(0, 0, 0), s0: SNOUT[0], s1: BELT.x0, r: 3.2, tone: "hi", material: "steel" });
T.round({ name: "crank.damper", group: damper, layer: live, F: X(0, 0, 0), s0: SNOUT[0] - 5.5, s1: SNOUT[0], r: 10.5, tone: "mid", crease: "lo", material: "gunmetal", details: { seams: [SNOUT[0] - 4.2, SNOUT[0] - 3.4, SNOUT[0] - 2.3, SNOUT[0] - 1.3], bolts: [{ s: SNOUT[0] - 5.5, r: 4.2, count: 4, size: 0.5, tone: "mid" }] } });
const FLY = [XR + 3.6, XR + 3.6 + 3];
T.round({ name: "crank.flywheel", ...C, F: X(0, 0, 0), s0: FLY[0], s1: FLY[1], r: 28, tone: "mid", crease: "lo", material: "steel", details: { ribs: { s0: FLY[0] + 0.4, s1: FLY[1] - 0.4, count: 96, seams: true, tone: "lo" }, bolts: [{ s: FLY[1], r: 7, count: 8, size: 0.5, tone: "mid" }, { s: FLY[1], r: 21, count: 6, size: 0.5, tone: "lo" }] } });

// ---------- timing belt ----------
// One toothed belt drives both camshafts from the crank, as on the original: crank pulley → tensioner
// (intake side) → intake cam → exhaust cam → idler (exhaust side) → back to the crank. The plastic
// timing covers are left off so the drive shows. Each straight run is a thin slab tangent to the two
// pulleys it joins; the idlers turn with the belt. In the explode the damper comes off the snout first,
// then the belt slides forward off its pulleys and rises with the head.
{
  for (const [i, d] of M.IDLERS.entries()) {
    T.round({ name: `${d.name}.pulley`, group: idlers[i], layer: live, F: X(0, d.y, d.z), s0: BELT.x0, s1: BELT.x1, r: M.IDLER_R, tone: "hi", crease: "lo", material: "steel", details: { seams: [BELT.x0 + 0.6, BELT.x1 - 0.6], bolts: [{ s: BELT.x0, r: 0, count: 1, size: 0.55 }, { s: BELT.x0, r: 1.5, count: 6, size: 0.3, tone: "lo" }] } });
    T.round({ name: `${d.name}.stub`, ...E, F: X(0, d.y, d.z), s0: BELT.x1, s1: XL - 3.2, r: 1.3, tone: "mid", material: "steel" });
  }
  const loop = [[0, 0, M.CRANK_PULLEY_R], [M.IDLERS[0].y, M.IDLERS[0].z, M.IDLER_R], [M.CAM_Y, M.CAM_Z, M.CAM_PULLEY_R], [-M.CAM_Y, M.CAM_Z, M.CAM_PULLEY_R], [M.IDLERS[1].y, M.IDLERS[1].z, M.IDLER_R]];
  const TH = 0.7;
  for (let k = 0; k < loop.length; k++) {
    const [ay, az, ar] = loop[k];
    const [by, bz, br] = loop[(k + 1) % loop.length];
    const L = Math.hypot(by - ay, bz - az);
    const d = [(by - ay) / L, (bz - az) / L];
    const right = [d[1], -d[0]]; // the loop runs anticlockwise in (y, z), so outside is to the right
    const c = (ar - br) / L;
    const sn = Math.sqrt(1 - c * c);
    const n = [d[0] * c + right[0] * sn, d[1] * c + right[1] * sn];
    const pa = [ay + (ar + 0.03) * n[0], az + (ar + 0.03) * n[1]];
    const pb = [by + (br + 0.03) * n[0], bz + (br + 0.03) * n[1]];
    const poly = hull2([pa, pb, [pb[0] + TH * n[0], pb[1] + TH * n[1]], [pa[0] + TH * n[0], pa[1] + TH * n[1]]]);
    T.prism({ name: `belt.run.${k + 1}`, group: belt, layer: live, F: X(BELT.x0 + 0.4, 0, 0), polygon: poly, s0: 0, s1: BELT.x1 - BELT.x0 - 0.8, tone: "lo", crease: "lo", material: "rubber", bevel: 0.15 });
  }
}

// ---------- pistons and rods ----------
for (let i = 0; i < CYL.length; i++) {
  const x = CYL[i];
  const zPin = M.pinZ(THROW[i]);
  const PG = { group: pistons[i], layer: live };
  const bottom = zPin + PIN_DROP;
  T.round({ name: `piston.${i + 1}`, ...PG, F: Z(x, 0), s0: bottom, s1: bottom + PISTON_H, r: BORE_R - 0.25, tone: "hi", crease: "lo", material: "steel", details: { seams: [bottom + PISTON_H - 1.2, bottom + PISTON_H - 2.4, bottom + PISTON_H - 3.6] } });
  for (const side of [-1, 1]) {
    const x0 = side < 0 ? x - M.ROD_W / 2 - 2.6 : x + M.ROD_W / 2;
    T.prism({ name: `piston.${i + 1}.boss.${side > 0 ? "b" : "a"}`, ...PG, F: X(x0, 0, 0), polygon: [[-3.6, zPin - 1.2], [3.6, zPin - 1.2], [3.6, bottom], [-3.6, bottom]], s0: 0, s1: 2.6, tone: "mid", material: "steel", bevel: 0.25, details: { dots: [{ at: [side > 0 ? 2.6 : 0, 0, zPin], normal: [side, 0, 0], size: 0.55 }] } });
  }
  // the rod, built at its true angle for crank angle 0
  const RG = { group: rods[i], layer: live };
  const t = THROW[i];
  const pinC = [x, -CR * Math.sin(t), CR * Math.cos(t)];
  const small = [x, 0, zPin];
  const dir = G.unit3(G.sub3(small, pinC));
  const RF = FR(pinC, [1, 0, 0], [0, 1, 0]);
  const dv = [G.dot3(dir, RF.u), G.dot3(dir, RF.v)];
  const nv = [-dv[1], dv[0]];
  const at = (s, w) => [dv[0] * s + nv[0] * w, dv[1] * s + nv[1] * w];
  T.round({ name: `rod.${i + 1}.big`, ...RG, F: X(x - M.ROD_W / 2, pinC[1], pinC[2]), s0: 0, s1: M.ROD_W, r: M.BIG_R, tone: "hi", crease: "lo", material: "chrome", details: { dots: [-1, 1].map((w) => ({ at: [M.ROD_W, ...at(0, w * 3.6)], normal: [1, 0, 0], size: 0.45 })) } });
  T.round({ name: `rod.${i + 1}.small`, ...RG, F: X(x - M.ROD_W / 2, 0, zPin), s0: 0, s1: M.ROD_W, r: M.SMALL_R, tone: "hi", crease: "lo", material: "chrome", details: { dots: [{ at: [M.ROD_W, 0, 0], normal: [1, 0, 0], size: 0.5 }] } });
  const beam = [at(M.BIG_R, -2.3), at(M.BIG_R, 2.3), at(ROD - M.SMALL_R, 1.5), at(ROD - M.SMALL_R, -1.5)];
  T.prism({ name: `rod.${i + 1}.beam`, ...RG, F: X(x - M.ROD_W / 2 + 0.7, pinC[1], pinC[2]), polygon: beam, s0: 0, s1: M.ROD_W - 1.4, tone: "hi", crease: "lo", material: "chrome", bevel: 0.25 });
}

// ---------- head, camshafts ----------
const HD = { group: head, layer: live };
const HEAD = { x0: XL - 4.4, x1: XR + 4.4, y: 15.6, z0: DECK + 0.6, z1: M.HEAD_TOP };
T.prism({ name: "head.gasket", ...HD, F: X(HEAD.x0, 0, 0), polygon: rect(-HEAD.y, DECK, HEAD.y, DECK + 0.6), s0: 0, s1: HEAD.x1 - HEAD.x0, tone: "lo", material: "copper" });
T.prism({ name: "head.body", ...HD, F: X(HEAD.x0, 0, 0), polygon: [[-HEAD.y, HEAD.z0], [HEAD.y, HEAD.z0], [HEAD.y, HEAD.z1 - 2], [HEAD.y - 2, HEAD.z1], [-HEAD.y + 2, HEAD.z1], [-HEAD.y, HEAD.z1 - 2]], s0: 0, s1: HEAD.x1 - HEAD.x0, tone: "hi", crease: "lo", material: "steel", bevel: 0.6, details: { seams: [], dots: CYL.flatMap((x) => [-1, 1].map((s) => ({ at: [x - HEAD.x0 + s * 6, HEAD.y, HEAD.z0 + 3], normal: [0, 1, 0], size: 0.5 }))) } });
for (const [name, g, y] of [["in", camIn, M.CAM_Y], ["ex", camEx, -M.CAM_Y]]) {
  const CG = { group: g, layer: live };
  const stops = [HEAD.x0 - 1.2, ...CYL.flatMap((x) => [x - 3.2, x + 3.2]), HEAD.x1 - 1];
  for (let j = 0; j < stops.length; j += 2) T.round({ name: `cam.${name}.shaft.${j / 2}`, ...CG, F: X(0, y, M.CAM_Z), s0: stops[j], s1: stops[j + 1], r: M.CAM_SHAFT_R, tone: "hi", material: "chrome" });
  for (let i = 0; i < CYL.length; i++) {
    const phase = M.camPhase(i, name);
    const ca = Math.cos(phase);
    const sa = Math.sin(phase);
    const egg = hull2([...circle(0, 0, M.CAM_BASE, 22), ...circle(0, M.CAM_LIFT, M.CAM_NOSE - M.CAM_LIFT, 10)]).map(([u, v]) => [u * ca - v * sa, u * sa + v * ca]);
    for (const dx of [-3.2, 0]) {
      T.prism({ name: `cam.${name}.lobe.${i + 1}.${dx < 0 ? "a" : "b"}`, ...CG, F: X(CYL[i] + dx, y, M.CAM_Z), polygon: egg, s0: 0, s1: 3.2, tone: "hi", crease: "lo", material: "chrome", bevel: 0.2 });
    }
  }
  T.round({ name: `cam.${name}.pulley`, ...CG, F: X(0, y, M.CAM_Z), s0: BELT.x0, s1: BELT.x1, r: M.CAM_PULLEY_R, tone: "mid", crease: "lo", material: "gunmetal", details: { ribs: { s0: BELT.x0 + 0.4, s1: BELT.x1 - 0.4, count: 44, seams: true, tone: "lo" }, bolts: [{ s: BELT.x0, r: 0, count: 1, size: 0.6 }, { s: BELT.x0, r: 3.4, count: 5, size: 0.45, tone: "lo" }] } });
  if (BELT.x1 < HEAD.x0 - 1.2) T.round({ name: `cam.${name}.nose`, ...CG, F: X(0, y, M.CAM_Z), s0: BELT.x1, s1: HEAD.x0 - 1.2, r: M.CAM_SHAFT_R, tone: "hi", material: "chrome" });
}
// cam bearing caps (on the head), one between each pair of cylinders
for (const [name, y] of [["in", M.CAM_Y], ["ex", -M.CAM_Y]]) {
  for (const x of MAINS) {
    const x0 = Math.max(HEAD.x0 + 1, Math.min(HEAD.x1 - 4, x - 1.5));
    T.prism({ name: `head.camcap.${name}.${x}`, ...HD, F: X(x0, y, 0), polygon: [[-4.4, M.CAM_Z + M.CAM_SHAFT_R + 0.05], [4.4, M.CAM_Z + M.CAM_SHAFT_R + 0.05], [4.4, M.CAM_Z + M.CAM_SHAFT_R + 2], [-4.4, M.CAM_Z + M.CAM_SHAFT_R + 2]], s0: 0, s1: 3, tone: "mid", material: "steel", bevel: 0.25, details: { dots: [-3.2, 3.2].map((u) => ({ at: [1.5, u, M.CAM_Z + M.CAM_SHAFT_R + 2], normal: [0, 0, 1], size: 0.4 })) } });
    T.prism({ name: `head.camseat.${name}.${x}`, ...HD, F: X(x0, y, 0), polygon: [[-4.4, HEAD.z1], [4.4, HEAD.z1], [4.4, M.CAM_Z - M.CAM_SHAFT_R - 0.05], [-4.4, M.CAM_Z - M.CAM_SHAFT_R - 0.05]], s0: 0, s1: 3, tone: "mid", material: "steel", bevel: 0.2 });
  }
}

// ---------- cam covers (explode upward first) ----------
const CV = { group: cover, layer: live };
const COVER_Z0 = M.CAM_Z + M.CAM_NOSE + 0.6;
for (const [name, y] of [["in", M.CAM_Y], ["ex", -M.CAM_Y]]) {
  const z0 = COVER_Z0;
  T.prism({ name: `cover.${name}`, ...CV, F: X(HEAD.x0 + 0.6, 0, 0), polygon: [[y - 6.8, z0], [y + 6.8, z0], [y + 6.8, z0 + 4], [y + 5.4, z0 + 7.4], [y - 5.4, z0 + 7.4], [y - 6.8, z0 + 4]], s0: 0, s1: HEAD.x1 - HEAD.x0 - 1.2, tone: "mid", crease: "lo", material: "gunmetal", bevel: 0.6, details: { seams: [3, HEAD.x1 - HEAD.x0 - 4.2] } });
}
// skirts: each cover is a box standing on the head's top face around its camshaft
for (const [name, y] of [["in", M.CAM_Y], ["ex", -M.CAM_Y]]) {
  for (const [w, a, b] of [["outer", y + Math.sign(y) * 5.6, y + Math.sign(y) * 6.4], ["inner", y - Math.sign(y) * 6.6, y - Math.sign(y) * 5.8]]) {
    T.prism({ name: `cover.${name}.${w}`, ...CV, F: X(HEAD.x0 + 0.6, 0, 0), polygon: rect(Math.min(a, b), HEAD.z1, Math.max(a, b), COVER_Z0), s0: 0, s1: HEAD.x1 - HEAD.x0 - 1.2, tone: "mid", crease: "lo", material: "gunmetal", bevel: 0.2, details: w === "outer" ? { dots: CYL.map((x) => ({ at: [x - HEAD.x0 - 0.6, Math.max(a, b) * (y > 0 ? 1 : 0) + Math.min(a, b) * (y > 0 ? 0 : 1), HEAD.z1 + 1.6], normal: [0, Math.sign(y), 0], size: 0.45 })) } : {} });
  }
}
const COIL = { z0: COVER_Z0 + 7.4 };
T.prism({ name: "cover.coilplate", ...CV, F: X(HEAD.x0 + 8, 0, 0), polygon: [[-6, COIL.z0], [6, COIL.z0], [5.2, COIL.z0 + 1.4], [-5.2, COIL.z0 + 1.4]], s0: 0, s1: HEAD.x1 - HEAD.x0 - 16, tone: "mid", crease: "lo", material: "gunmetal", bevel: 0.3, details: { dots: [HEAD.x0 + 10, ...MAINS.slice(1, -1), HEAD.x1 - 10].map((x) => ({ at: [x - HEAD.x0 - 8, 0, COIL.z0 + 1.4], normal: [0, 0, 1], size: 0.5 })) } });
for (let i = 0; i < CYL.length; i++) {
  T.prism({ name: `coil.${i + 1}`, ...CV, plan: { x: CYL[i] - 3.4, y: -4.2, w: 6.8, d: 8.4, r: 1.6 }, z: COIL.z0 + 1.4, h: 3.2, steps: 3, tone: "hi", crease: "lo", material: "chrome", bevel: 0.4, details: { seams: [COIL.z0 + 2.4], dots: [{ at: [COIL.z0 + 4.6, CYL[i], 2.2], normal: [0, 0, 1], size: 0.55 }] } });
}
T.round({ name: "cover.filler", ...CV, F: Z(CYL[4] + 11, M.CAM_Y + 2.4), s0: COVER_Z0 + 7.4, s1: COVER_Z0 + 9.2, r: 2.8, tone: "hi", crease: "lo", material: "steel", details: { ribs: { s0: COVER_Z0 + 7.7, s1: COVER_Z0 + 8.9, count: 40, seams: true, tone: "lo" } } });

// ---------- intake: runners and plenum on the cutaway side ----------
const IN = { group: intake, layer: live };
// As on the original the plenum sits high, level with the cam cover, and the six runners climb to it
// from the head ports; each runner leaves an angled port stub on the manifold flange.
const PLENUM = { y: HEAD.y + 10, z: M.HEAD_TOP + 6, r: 6.4 };
const FLANGE_Y = HEAD.y + 1.6;
T.prism({ name: "intake.flange", ...IN, F: X(HEAD.x0 + 2, 0, 0), polygon: rect(HEAD.y, HEAD.z0 + 3, FLANGE_Y, HEAD.z1 - 2), s0: 0, s1: HEAD.x1 - HEAD.x0 - 4, tone: "mid", material: "steel", bevel: 0.3, details: { dots: CYL.flatMap((x) => [-1, 1].map((s) => ({ at: [x + s * 5 - HEAD.x0 - 2, FLANGE_Y, HEAD.z0 + 4.6], normal: [0, 1, 0], size: 0.45 }))) } });
const RUNNER_R = 2.9;
for (let i = 0; i < CYL.length; i++) {
  const sz = HEAD.z0 + 7.4;
  const hw = RUNNER_R + 0.4;
  // the port face is square to the runner, which aims at the plenum's axis from the face centre
  let sy = FLANGE_Y + 3;
  let p = [1, 0];
  for (let it = 0; it < 20; it++) {
    const dyz = G.unit3([0, PLENUM.y - sy, PLENUM.z - sz]);
    p = [dyz[2], -dyz[1]]; // perpendicular to the runner in (y, z)
    sy = FLANGE_Y + 0.8 + hw * Math.abs(p[0]);
  }
  const S = [sy, sz];
  const q1 = [S[0] + hw * p[0], S[1] + hw * p[1]];
  const q2 = [S[0] - hw * p[0], S[1] - hw * p[1]];
  T.prism({ name: `intake.port.${i + 1}`, ...IN, F: X(CYL[i] - 3.7, 0, 0), polygon: hull2([[FLANGE_Y, q1[1]], q1, q2, [FLANGE_Y, q2[1]]]), s0: 0, s1: 7.4, tone: "hi", crease: "lo", material: "steel", bevel: 0.25 });
  const from = [CYL[i], S[0], S[1]];
  const centre = [CYL[i], PLENUM.y, PLENUM.z];
  const dir = G.unit3(G.sub3(centre, from));
  const length = G.len3(G.sub3(centre, from)) - PLENUM.r - 0.05;
  T.round({ name: `intake.runner.${i + 1}`, ...IN, F: FR(from, dir, [1, 0, 0]), s0: 0, s1: length, r: RUNNER_R, tone: "hi", crease: "lo", material: "steel", details: { seams: [1.2] } });
}
T.round({ name: "intake.plenum", ...IN, F: X(0, PLENUM.y, PLENUM.z), s0: HEAD.x0 + 4, s1: HEAD.x1 - 6, r: PLENUM.r, ends: ["flat", "flat"], tone: "hi", crease: "lo", material: "steel", details: { seams: [HEAD.x0 + 7, HEAD.x1 - 9] } });
T.round({ name: "intake.throttle", ...IN, F: X(0, PLENUM.y, PLENUM.z), s0: HEAD.x0 - 6, s1: HEAD.x0 + 4, r: 4.2, tone: "mid", crease: "lo", material: "gunmetal", details: { seams: [HEAD.x0 - 4] } });

// ---------- exhaust manifold and twin turbos on the far side ----------
const EXH = { group: exhaust, layer: live };
T.prism({ name: "exhaust.flange", ...EXH, F: X(HEAD.x0 + 2, 0, 0), polygon: rect(-HEAD.y - 1.6, HEAD.z0 + 3, -HEAD.y, HEAD.z1 - 2), s0: 0, s1: HEAD.x1 - HEAD.x0 - 4, tone: "mid", material: "gunmetal", bevel: 0.3 });
const COLLECT = { y: -HEAD.y - 10, z: (HEAD.z0 + HEAD.z1) / 2, r: 3.8 };
for (let i = 0; i < CYL.length; i++) {
  const from = [CYL[i], -HEAD.y - 1.6, (HEAD.z0 + HEAD.z1) / 2];
  const centre = [CYL[i], COLLECT.y, COLLECT.z];
  const dir = G.unit3(G.sub3(centre, from));
  const length = G.len3(G.sub3(centre, from)) - COLLECT.r - 0.15;
  T.round({ name: `exhaust.pipe.${i + 1}`, ...EXH, F: FR(from, dir, [1, 0, 0]), s0: 0, s1: length, r: 2.6, tone: "mid", crease: "lo", material: "gunmetal" });
}
const TURBO_R = 8.6;
const TURBO_AT = [];
for (const [j, xc] of [[1, -34], [2, 34]]) {
  const logX = j === 1 ? [CYL[0] - 4, -3] : [3, CYL[5] + 4];
  T.round({ name: `exhaust.log.${j}`, ...EXH, F: X(0, COLLECT.y, COLLECT.z), s0: logX[0], s1: logX[1], r: COLLECT.r, tone: "mid", crease: "lo", material: "gunmetal", details: { seams: [logX[0] + 1.2, logX[1] - 1.2] } });
  const TC = [xc, COLLECT.y, COLLECT.z - COLLECT.r - 4 - TURBO_R];
  TURBO_AT.push(TC);
  T.round({ name: `turbo.${j}.stub`, ...EXH, F: Z(xc, COLLECT.y), s0: TC[2] + TURBO_R + 0.05, s1: COLLECT.z - COLLECT.r - 0.05, r: 2.6, tone: "mid", material: "gunmetal" });
  T.round({ name: `turbo.${j}.hot`, ...EXH, F: Y(xc, COLLECT.y, TC[2]), s0: -4, s1: 4, r: TURBO_R, tone: "mid", crease: "lo", material: "copper", details: { seams: [-2.8, 2.8] } });
  T.round({ name: `turbo.${j}.core`, ...EXH, F: Y(xc, COLLECT.y, TC[2]), s0: -9, s1: -4, r: 5, tone: "mid", material: "steel", details: { seams: [-6.5] } });
  T.round({ name: `turbo.${j}.cold`, ...EXH, F: Y(xc, COLLECT.y, TC[2]), s0: -16, s1: -9, r: 8.2, tone: "hi", crease: "lo", material: "steel", details: { seams: [-10.4], bolts: [{ s: -16, r: 0, count: 1, size: 0.6 }, { s: -16, r: 5.6, count: 8, size: 0.4, tone: "lo" }] } });
}

// ---------- boost: compressor outlets → charge pipe → front intercooler → throttle ----------
// Each compressor housing (axis along y) carries an outlet block tangent to its top. A riser climbs from
// each block into a silicone elbow; one charge pipe runs forward along the exhaust side, crosses the
// front of the engine through the intercooler and turns into the throttle body. The whole run lifts off
// as one assembly in the exploded view. Air enters each compressor axially through a cone filter.
{
  const BO = { group: boost, layer: live };
  const COLD_R = 8.2;
  const RUN = { y: -38, z: PLENUM.z, r: 2.9 };
  const H = 4; // elbow half size
  const IC = { x0: -98, x1: -88, y: 20, z0: RUN.z - 12, z1: RUN.z + 12 };
  const xc = (j) => TURBO_AT[j][0];
  const elbow = (name, x, y, z, extra = {}) => T.prism({ name, ...BO, plan: { x: x - H, y: y - H, w: 2 * H, d: 2 * H, r: 1.4 }, z: z - H, h: 2 * H, steps: 3, tone: "mid", crease: "lo", material: "rubber", bevel: 0.4, details: { seams: [z - H + 1.4, z + H - 1.4] }, ...extra });
  const pipe = (name, F, s0, s1, extra = {}) => T.round({ name, ...BO, F, s0, s1, r: RUN.r, tone: "hi", crease: "lo", material: "steel", ...extra });
  for (const [j, TC] of TURBO_AT.entries()) {
    const top = TC[2] + COLD_R;
    const y0 = TC[1] - 13.6;
    // outlet block on the compressor scroll (exhaust group: it stays with the turbo)
    T.prism({ name: `turbo.${j + 1}.outlet`, group: exhaust, layer: live, plan: { x: TC[0] - 3.6, y: y0 - 3.4, w: 7.2, d: 6.8, r: 1 }, z: top, h: 3, steps: 3, tone: "mid", crease: "lo", material: "steel", bevel: 0.3, details: { dots: [[-2.4, -2.2], [2.4, 2.2]].map(([a, b]) => ({ at: [top + 3, TC[0] + a, y0 + b], normal: [0, 0, 1], size: 0.4 })) } });
    pipe(`boost.riser.${j + 1}`, Z(TC[0], y0), top + 3, RUN.z - H, { details: { seams: [top + 4.2] } });
    elbow(`boost.elbow.${j + 1}`, TC[0], y0, RUN.z);
  }
  const yRun = TURBO_AT[0][1] - 13.6;
  // between the two turbo elbows, and from the front one to the corner elbow
  pipe("boost.pipe.mid", X(0, yRun, RUN.z), xc(0) + H, xc(1) - H, { details: { seams: [xc(0) + H + 1.4, xc(1) - H - 1.4] } });
  const XF = (IC.x0 + IC.x1) / 2;
  pipe("boost.pipe.front", X(0, yRun, RUN.z), XF + H, xc(0) - H, { details: { seams: [XF + H + 1.4, xc(0) - H - 1.4] } });
  elbow("boost.elbow.corner", XF, yRun, RUN.z);
  pipe("boost.pipe.in", Y(XF, 0, RUN.z), yRun + H, -IC.y, { details: { seams: [yRun + H + 1.4, -IC.y - 1.4] } });
  // intercooler: two end tanks and a finned core
  const icPoly = rect(IC.x0, IC.z0, IC.x1, IC.z1);
  const YF = (y) => ({ o: [0, y, 0], a: [0, 1, 0], u: [1, 0, 0], v: [0, 0, 1] });
  const fins = Array.from({ length: 27 }, (_, i) => -IC.y + 5.5 + (i * (2 * IC.y - 11)) / 26);
  T.prism({ name: "boost.ic.tank.a", ...BO, F: YF(0), polygon: [[IC.x0 + 1, IC.z0 - 1], [IC.x1 - 1, IC.z0 - 1], [IC.x1 - 1, IC.z1 + 1], [IC.x0 + 1, IC.z1 + 1]], s0: -IC.y, s1: -IC.y + 4, tone: "mid", crease: "lo", material: "steel", bevel: 0.4, details: { seams: [-IC.y + 1.2] } });
  T.prism({ name: "boost.ic.core", ...BO, F: YF(0), polygon: icPoly, s0: -IC.y + 4, s1: IC.y - 4, tone: "hi", crease: "lo", material: "gunmetal", bevel: 0.3, details: { seams: fins } });
  T.prism({ name: "boost.ic.tank.b", ...BO, F: YF(0), polygon: [[IC.x0 + 1, IC.z0 - 1], [IC.x1 - 1, IC.z0 - 1], [IC.x1 - 1, IC.z1 + 1], [IC.x0 + 1, IC.z1 + 1]], s0: IC.y - 4, s1: IC.y, tone: "mid", crease: "lo", material: "steel", bevel: 0.4, details: { seams: [IC.y - 1.2] } });
  // out of the intercooler, round the corner, into the throttle body
  const yT = PLENUM.y;
  pipe("boost.pipe.out", Y(XF, 0, RUN.z), IC.y, yT - H, { details: { seams: [IC.y + 1.4, yT - H - 1.4] } });
  elbow("boost.elbow.throttle", XF, yT, RUN.z);
  pipe("boost.pipe.throttle", X(0, yT, RUN.z), XF + H, HEAD.x0 - 6, { r: 3.4, details: { seams: [XF + H + 1.2] } });
  // blow-off valve on top of the last elbow
  T.round({ name: "boost.bov", ...BO, F: Z(XF, yT), s0: RUN.z + H, s1: RUN.z + H + 4.4, r: 2.4, tone: "hi", crease: "lo", material: "brass", details: { seams: [RUN.z + H + 1.4], bolts: [{ s: RUN.z + H + 4.4, r: 0, count: 1, size: 0.5 }] } });
}

// ---------- air intake: airbox with filter, air-flow meter and snorkel, ducts to both compressors ----------
// Fresh air comes in through the snorkel, is filtered in the airbox, passes the air-flow meter and
// splits into two ducts that turn into each compressor's axial inlet. It travels with the turbos.
{
  const AI = { group: exhaust, layer: live };
  const H = 4;
  const R = 3.6;
  const yE = TURBO_AT[0][1] - 16 - 4.4 - H; // elbow centre in front of each compressor inlet
  const zA = TURBO_AT[0][2];
  const BOX = { x0: -13, x1: 13, y0: yE - 6, y1: yE + 6, z0: zA - 7.3, z1: zA + 6.7 };
  for (const [j, TC] of TURBO_AT.entries()) {
    const face = TC[1] - 16;
    T.round({ name: `air.inlet.${j + 1}`, ...AI, F: Y(TC[0], 0, zA), s0: yE + H, s1: face, r: R, tone: "hi", crease: "lo", material: "rubber", details: { seams: [face - 1.2, yE + H + 1.2] } });
    T.prism({ name: `air.elbow.${j + 1}`, ...AI, plan: { x: TC[0] - H, y: yE - H, w: 2 * H, d: 2 * H, r: 1.4 }, z: zA - H, h: 2 * H, steps: 3, tone: "mid", crease: "lo", material: "rubber", bevel: 0.4, details: { seams: [zA - H + 1.4, zA + H - 1.4] } });
    const side = Math.sign(TC[0]);
    const a = side * BOX.x1;
    const b = TC[0] - side * H;
    T.round({ name: `air.duct.${j + 1}`, ...AI, F: X(0, yE, zA), s0: Math.min(a, b), s1: Math.max(a, b), r: R, tone: "hi", crease: "lo", material: "rubber", details: { seams: [Math.min(a, b) + 1.2, Math.max(a, b) - 1.2] } });
  }
  T.prism({ name: "air.box", ...AI, plan: { x: BOX.x0, y: BOX.y0, w: BOX.x1 - BOX.x0, d: BOX.y1 - BOX.y0, r: 2.2 }, z: BOX.z0, h: BOX.z1 - BOX.z0 - 2, steps: 3, tone: "mid", crease: "lo", material: "rubber", bevel: 0.6, details: { seams: [BOX.z0 + 2] } });
  const clips = [[BOX.x0 + 4, BOX.y0], [BOX.x1 - 4, BOX.y0], [BOX.x0 + 4, BOX.y1], [BOX.x1 - 4, BOX.y1]];
  T.prism({ name: "air.lid", ...AI, plan: { x: BOX.x0 + 0.4, y: BOX.y0 + 0.4, w: BOX.x1 - BOX.x0 - 0.8, d: BOX.y1 - BOX.y0 - 0.8, r: 2 }, z: BOX.z1 - 2, h: 2, steps: 3, tone: "hi", crease: "lo", material: "gunmetal", bevel: 0.4, details: { dots: clips.map(([x, y]) => ({ at: [BOX.z1 - 1, x, y], normal: [0, Math.sign(y - yE), 0], size: 0.55 })) } });
  // air-flow meter and snorkel on the airbox's outer face
  const yo = BOX.y0;
  T.round({ name: "air.meter", ...AI, F: Y(0, 0, zA), s0: yo - 5, s1: yo, r: 4.4, tone: "hi", crease: "lo", material: "steel", details: { seams: [yo - 4, yo - 1] } });
  T.prism({ name: "air.meter.plug", ...AI, plan: { x: -1.8, y: yo - 3.8, w: 3.6, d: 2.6, r: 0.6 }, z: zA + 4.4, h: 1.8, steps: 2, tone: "mid", material: "rubber", bevel: 0.2 });
  T.round({ name: "air.snorkel", ...AI, F: Y(0, 0, zA), s0: yo - 9, s1: yo - 5, r: [6, 4.4], tone: "hi", crease: "lo", material: "rubber", details: { seams: [yo - 8] } });
}

// ---------- exhaust: turbine outlets → downpipes → catalyst → silencer → tailpipe ----------
// Each turbine housing has an outlet block tangent to its underside; a downpipe drops from it into an
// elbow low on the exhaust side. The two flows join, turn outward, pass the catalytic converter and the
// silencer, and leave through the tailpipe past the flywheel. The lower run drops away in the explode.
{
  const XL_ = { group: exlow, layer: live };
  const H = 4;
  const R = 3;
  const zR = 14;
  const yR = TURBO_AT[0][1];
  const yC = yR - 16.4;
  const pipe = (name, F, s0, s1, extra = {}) => T.round({ name, ...XL_, F, s0, s1, r: R, tone: "mid", crease: "lo", material: "gunmetal", ...extra });
  const elbow = (name, x, y) => T.prism({ name, ...XL_, plan: { x: x - H, y: y - H, w: 2 * H, d: 2 * H, r: 1.4 }, z: zR - H, h: 2 * H, steps: 3, tone: "mid", crease: "lo", material: "gunmetal", bevel: 0.4, details: { seams: [zR - H + 1.4, zR + H - 1.4] } });
  for (const [j, TC] of TURBO_AT.entries()) {
    const bottom = TC[2] - TURBO_R;
    T.prism({ name: `turbo.${j + 1}.exit`, group: exhaust, layer: live, plan: { x: TC[0] - 3.8, y: yR - 3.8, w: 7.6, d: 7.6, r: 1 }, z: bottom - 3, h: 3, steps: 3, tone: "mid", crease: "lo", material: "copper", bevel: 0.3, details: { dots: [[-2.6, -2.6], [2.6, 2.6], [-2.6, 2.6], [2.6, -2.6]].map(([a, b]) => ({ at: [bottom - 3, TC[0] + a, yR + b], normal: [0, 0, -1], size: 0.4 })) } });
    pipe(`exhaust.down.${j + 1}`, Z(TC[0], yR), zR + H, bottom - 3, { details: { seams: [bottom - 4.4, zR + H + 1.4] } });
    elbow(`exhaust.elbow.${j + 1}`, TC[0], yR);
  }
  const [x1, x2] = TURBO_AT.map((TC) => TC[0]);
  pipe("exhaust.join", X(0, yR, zR), x1 + H, x2 - H, { details: { seams: [x1 + H + 1.4, x2 - H - 1.4] } });
  pipe("exhaust.out", Y(x2, 0, zR), yC + H, yR - H);
  elbow("exhaust.elbow.out", x2, yC);
  const C0 = x2 + H;
  T.round({ name: "exhaust.cat.in", ...XL_, F: X(0, yC, zR), s0: C0, s1: C0 + 4, r: [R, 5.6], tone: "hi", crease: "lo", material: "steel" });
  T.round({ name: "exhaust.cat", ...XL_, F: X(0, yC, zR), s0: C0 + 4, s1: C0 + 15, r: 5.6, tone: "hi", crease: "lo", material: "steel", details: { seams: [C0 + 5.2, C0 + 13.8], ribs: { s0: C0 + 5.2, s1: C0 + 13.8, count: 28, seams: true, tone: "lo" } } });
  T.round({ name: "exhaust.cat.out", ...XL_, F: X(0, yC, zR), s0: C0 + 15, s1: C0 + 19, r: [5.6, R], tone: "hi", crease: "lo", material: "steel" });
  const M0 = C0 + 22;
  pipe("exhaust.mid", X(0, yC, zR), C0 + 19, M0);
  T.round({ name: "exhaust.silencer", ...XL_, F: X(0, yC, zR), s0: M0, s1: M0 + 20, r: 7.2, tone: "hi", crease: "lo", material: "chrome", details: { seams: [M0 + 1.4, M0 + 18.6] } });
  pipe("exhaust.tail", X(0, yC, zR), M0 + 20, M0 + 27, { r: 2.4 });
  T.round({ name: "exhaust.tip", ...XL_, F: X(0, yC, zR), s0: M0 + 27, s1: M0 + 31, r: 3.2, tone: "hi", crease: "lo", material: "chrome", details: { seams: [M0 + 30.2] } });
}

// ---------- oil pan ----------
const PN = { group: pan, layer: live };
T.prism({ name: "pan.rail", ...PN, F: X(XL - 3.2, 0, 0), polygon: rect(-CRANKCASE_Y - WALL_T, SKIRT_Z0 - 1.6, CRANKCASE_Y + WALL_T, SKIRT_Z0 - 0.05), s0: 0, s1: XR - XL + 6.4, tone: "mid", material: "gunmetal", bevel: 0.3 });
T.prism({ name: "pan.sump", ...PN, F: X(XL - 1.6, 0, 0), polygon: [[-CRANKCASE_Y - 1, SKIRT_Z0 - 1.6], [CRANKCASE_Y + 1, SKIRT_Z0 - 1.6], [CRANKCASE_Y - 3, SKIRT_Z0 - 15], [-CRANKCASE_Y + 3, SKIRT_Z0 - 15]], s0: 0, s1: XR - XL + 3.2, tone: "mid", crease: "lo", material: "steel", bevel: 0.5, details: { seams: [] } });

// ---------- static base under the platter ----------
const BASE = { x: -84, y: -84, w: 168, d: 168, r: 14 };
{
  const z = PLATTER_Z - 9;
  const svg = k.solidSvg(k.slabOf(BASE, z, 9, P, 8, 1.4), { tone: "lo", inner: k.lineSvg(k.sideSeam(BASE, z + 3, P, 8), { tone: "faint" }) });
  R.put({ name: "stand.base", layer: "back", at: [0, 0, z], svg, shapes: [R.solid(Object.assign(A.slab(BASE, z, 9, { ground: true }), { name: "stand.base" }))] });
}

const verify = argv.includes("--verify");
const t0 = Date.now();
const out = T.build({ statics: R.items, poses, verify, strict: !argv.includes("--loose") });
console.log(`build ${(Date.now() - t0) / 1000}s · ${out.report.parts} parts`);
A.settle(R, P);
if (argv.includes("--audit")) {
  A.auditOrExit(R, P);
  TA.orbitOrExit(T, R, P, { sweep: { at: (x) => follow({ engine: x, crank: 0, explode: 0 }), from: 0, to: 360, frame: 1 }, clips: [{ name: "run", at: (t) => follow({ engine: 30, crank: t, explode: 0 }), from: 0, to: 720, frame: 2 }, { name: "explode", at: (t) => follow({ engine: -30, crank: 90 + 120 * t, explode: t }), from: 0, to: 1, frame: 1 / 90 }], quick: argv.includes("--quick"), only: argv.find((a) => a.startsWith("--only="))?.slice(7).split(",") ?? null });
}

const BACK = [`<path class="iso-halo" d="${k.haloOf(BASE, PLATTER_Z - 9, 9, P)}"/>`, ...R.items.filter((i) => i.layer === "back").map((i) => i.svg)];
const LABEL = "Un motore sei cilindri in linea biturbo su un supporto girevole, sezionato sul lato aspirazione per mostrare pistoni, bielle e albero motore al lavoro.";
const backSvg = k.figureSvg({ width: WIDTH, height: HEIGHT, label: LABEL, body: BACK });
const stage = `<div class="iso-stage iso-turn se-stage" tabindex="0" role="slider" aria-label="Motore: trascina per ruotare il supporto, tocca o premi E per l\'esploso, frecce su e giù per i giri" aria-valuemin="0" aria-valuemax="360" aria-valuenow="0">${backSvg}${out.layerSvg("engine", { width: WIDTH, height: HEIGHT })}</div>`;
const DATA = { turn: out.data, model: M.DATA };
const CSS = out.css + "\n" + readFileSync(join(HERE, "engine.css"), "utf8");
const LIVE = readFileSync(join(HERE, "live.js"), "utf8").replace("__DATA__", JSON.stringify(DATA)).replace("const follow = null;", M.followSource());
const body = k.plateHtml({
  fig: "Fig 2JZ",
  title: "Sei in linea, biturbo",
  hint: "Trascina: ruota · tocca o E: esploso · ↑↓ giri",
  readout: "900 giri/min · 0,00 bar · scoppio cil. 1",
  keys: [
    { mark: "raised", label: "Albero, bielle e pistoni: un solo manovellismo" },
    { mark: "lit", label: "Il cilindro in fase di scoppio e la sua bobina" },
    { mark: "raised", label: "In azzurro: turbo e condotti in pressione" },
  ],
  caption: "Un sei cilindri in linea da 3,0 litri del tipo 2JZ-GTE: alesaggio e corsa 86 × 86 mm, bielle da 142 mm, ordine di scoppio 1-5-3-6-2-4. Le sei manovelle sono sfasate di 120°, quindi un cilindro scoppia ogni terzo di giro; gli alberi a camme girano a metà velocità dell'albero motore, trascinati da una cinghia dentata con tendicinghia e rullo di rinvio (i carter della distribuzione sono tolti per mostrarla). Il collettore d'aspirazione ha il plenum alto, accanto al coperchio punterie, con sei condotti che salgono dalla testata. Sovralimentazione con due turbo sequenziali: il primo inizia a spingere verso 1.800 giri, il secondo entra verso 4.000; l'aria entra dalla presa, passa il filtro e il debimetro e si divide verso i due compressori; compressa, attraversa l'intercooler frontale e arriva alla farfalla, fino a circa 0,8 bar (valori di serie indicativi). I gas di scarico escono dalle turbine nei downpipe, si uniscono e passano catalizzatore e silenziatore prima del terminale. Il lato aspirazione del basamento è sezionato per mostrare il manovellismo; il moto è rallentato cinquanta volte.",
  body: `<style>${CSS}</style>${stage}`,
});
const page = k.pageHtml({ title: "Motore sei in linea biturbo (tipo 2JZ)", theme, body, script: turnScript() + (verify ? `window.__isoVerify = ${JSON.stringify(out.verify)};\n` : "") + LIVE, width: 720 });
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const name = `supra-engine${verify ? "-verify" : ""}${theme === "light" ? "-light" : ""}.html`;
  writeFileSync(join(HERE, name), page);
  console.log(`wrote ${name} · ${(page.length / 1024).toFixed(0)} KB · ${out.report.parts} parts · ${out.report.layers.map((l) => `${l.name}: ${l.planar} planes, ${l.dynamic} dynamic`).join(" · ")} · build ${out.report.seconds.toFixed(1)} s`);
}
export { out };
