import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import * as k from "../../kit/iso-kit.mjs";
import * as G from "../../kit/lathe.mjs";
import { kitScript } from "../../scripts/inline-kit.mjs";
import { MODEL as M, profileOf, workpieceSvg, jawsSvg, faceSvg, wheelYSvg } from "./parts.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const theme = process.argv.includes("--light") ? "light" : "dark";

const WIDTH = 640;
const HEIGHT = 400;
const AX = M.axisZ;

// World units are millimetres of a bench lathe: 300 mm between centres, 90 mm centre height.
const TRAY = { x: -338, y: -78, w: 616, d: 184, r: 10 };
const TRAY_H = 9;
const BED = { x: -300, y: -45, w: 552, d: 90, r: 3 };
const BED_Z = 40;
const BED_TOP = 60;
const HEAD = { x: -300, y: -55, w: 135, d: 110, r: 5 };
const HEAD_TOP = 205;
const TAIL_X = 150;

const P = k.fitProjection(
  [...k.boxCorners(TRAY, -8, TRAY_H), [HEAD.x, HEAD.y, HEAD_TOP], [HEAD.x + HEAD.w, HEAD.y + HEAD.d, HEAD_TOP], [262, 0, AX + 24]],
  WIDTH,
  HEIGHT,
  { pad: 26, azimuth: 52, elevation: 32, headroom: 8 },
);

const at = (point) => k.iso(point, P);
const S = (paths, style) => k.solidSvg(paths, style);
const L = (d, style) => k.lineSvg(d, style);
const D = (points, style) => k.dotsSvg(points, style);
const byDepth = (points) => [...points].sort((a, b) => k.depthOf([a[0], a[1], 0], P) - k.depthOf([b[0], b[1], 0], P));
const alongX = (y, z) => G.frameOf([0, y, z], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
const alongY = (x, z) => G.frameOf([x, 0, z], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
const SPINDLE = alongX(0, AX);
const halo = (plan, z, h, blur = 0) => `<path class="iso-halo" d="${k.haloOf(plan, z, h, P)}"${blur ? ` style="filter:blur(${blur}px)"` : ""}/>`;
// A thin plate on the front (+y) face, with a ring of screws.
const frontPlate = (x0, x1, y, z0, z1) => {
  const plan = { x: x0, y, w: x1 - x0, d: 1.4, r: 0.6 };
  return S(k.slabOf(plan, z0, z1 - z0, P, 2, 0.3), { tone: "mid", crease: "faint" }) + D([[x0 + 2.5, z0 + 2.5], [x1 - 2.5, z0 + 2.5], [x0 + 2.5, z1 - 2.5], [x1 - 2.5, z1 - 2.5]].map(([x, z]) => at([x, y + 1.4, z])), { size: 0.45 });
};
const rules = (x0, x1, y, zs) => L(zs.map((z) => k.segment([x0, y, z], [x1, y, z], P)).join(""), { tone: "faint", free: true });

// ---------- base: chip tray, feet, splash guard, pedestals ----------
function base() {
  const out = [halo(TRAY, -8, TRAY_H + 8)];
  for (const [x, y] of byDepth(k.corners(TRAY, 18))) {
    out.push(S(k.cylinder(x, y, 9, -8, 2, P, 28), { tone: "lo" }));
    out.push(S(k.cylinder(x, y, 7, -6, 6, P, 28), { tone: "lo" }));
  }
  out.push(S(k.slabOf(TRAY, 0, TRAY_H, P, 8, 1.2), { tone: "lo" }));
  const floor = k.insetPlan(TRAY, 7);
  out.push(L(k.planOutline(floor, TRAY_H, P, 8), { tone: "faint" }));
  out.push(D(k.corners(TRAY, 3.5).map(([x, y]) => at([x, y, TRAY_H])), { size: 0.5 }));
  // drain plug in the tray floor, front right
  out.push(L(k.ring(236, 90, 4, TRAY_H, P, 20), { tone: "lo" }), D([at([236, 90, TRAY_H])], { size: 0.5 }));
  // ruler strip along the tray front
  const strip = { x: -180, y: TRAY.y + TRAY.d - 12, w: 140, d: 6, r: 1 };
  out.push(S(k.slabOf(strip, TRAY_H, 0.6, P, 3), { tone: "lo", crease: "none" }));
  const ticks = k.topTicks(strip.x + 4, strip.x + strip.w - 4, 5, 5, strip.y + 0.6, TRAY_H + 0.6, [1.6, 3], P);
  out.push(L(ticks.minor, { tone: "lo" }), L(ticks.major, { tone: "mid" }));
  out.push(D([at([strip.x + 2, strip.y + 3, TRAY_H + 0.6]), at([strip.x + strip.w - 2, strip.y + 3, TRAY_H + 0.6])], { size: 0.4 }));
  // splash guard at the back
  const guard = { x: -296, y: -76, w: 540, d: 5, r: 1 };
  out.push(S(k.slabOf(guard, TRAY_H, 118, P, 3, 0.5), { tone: "lo", crease: "faint" }));
  out.push(L(k.lineOnTop([guard.x, guard.y + 2.5], [guard.x + guard.w, guard.y + 2.5], TRAY_H + 118, P), { tone: "faint" }));
  // pedestals
  for (const plan of [{ x: -292, y: -40, w: 118, d: 80, r: 4 }, { x: 150, y: -40, w: 92, d: 80, r: 4 }]) {
    out.push(S(k.slabOf(plan, TRAY_H, BED_Z - TRAY_H, P, 4, 0.8), { tone: "lo", crease: "faint" }));
    out.push(L(k.sideSeam(plan, TRAY_H + 5, P, 4), { tone: "faint" }));
    const vent = { x: plan.x + 14, y: plan.y + plan.d, w: plan.w - 28, d: 0, r: 0 };
    for (let i = 0; i < 4; i++) {
      const z = TRAY_H + 10 + i * 4.5;
      out.push(S(k.slabOf({ x: vent.x + i * 0, y: plan.y + plan.d - 0.2, w: vent.w, d: 0.6, r: 0.3 }, z, 1.6, P, 2), { tone: "lo", crease: "none" }));
    }
  }
  return out.join("");
}

// ---------- bed, ways, rack, lead screw and feed rod, gearbox ----------
function bed() {
  const out = [];
  out.push(S(k.slabOf(BED, BED_Z, BED_TOP - BED_Z, P, 3, 0.6), { tone: "mid", crease: "faint" }));
  // ribs visible through the gap between the ways
  out.push(L(k.planOutline({ x: BED.x + 140, y: -24, w: BED.w - 145, d: 48, r: 1 }, BED_TOP, P, 2), { tone: "faint" }));
  for (let x = -140; x < 250; x += 26) out.push(L(k.lineOnTop([x, -24], [x, 24], BED_TOP, P), { tone: "faint" }));
  // ways: back flat way, front prismatic way (drawn as a stepped pair)
  for (const y of [-42, 28]) {
    const way = { x: BED.x + 135, y, w: BED.w - 135, d: 14, r: 1 };
    out.push(S(k.slabOf(way, BED_TOP, 3, P, 2, 0.4), { tone: "mid", crease: "faint" }));
    out.push(S(k.slabOf(k.insetPlan(way, 3.5), BED_TOP + 3, 1.2, P, 2, 0.3), { tone: "hi", crease: "faint" }));
  }
  // rack under the front way
  const rack = { x: -175, y: 45, w: 405, d: 3, r: 0.5 };
  out.push(S(k.slabOf(rack, 50, 8, P, 2), { tone: "lo", crease: "faint" }));
  const teeth = [];
  for (let x = rack.x + 2; x < rack.x + rack.w - 1; x += 3) teeth.push(k.segment([x, rack.y + rack.d, 50], [x, rack.y + rack.d, 58], P));
  out.push(L(teeth.join(""), { tone: "lo" }));
  // end bracket carrying the screws
  const bracket = { x: 240, y: 45, w: 10, d: 22, r: 1.2 };
  out.push(S(k.slabOf(bracket, 16, 34, P, 3, 0.4), { tone: "mid" }));
  out.push(D([at([245, 67, 46]), at([245, 67, 20])], { size: 0.5 }));
  // Norton gearbox at the left end, in front of the bed
  const box = { x: -300, y: 45, w: 92, d: 27, r: 2 };
  out.push(S(k.slabOf(box, 14, 44, P, 3, 0.6), { tone: "mid" }));
  out.push(frontPlate(-292, -250, 72, 30, 52));
  out.push(rules(-288, -254, 73.4, [36, 39, 42, 45, 48]));
  for (const x of [-236, -220]) {
    const F = alongY(x, 40);
    out.push(S(G.disc(72, 76, 5.5, F, P), { tone: "mid" }));
    out.push(S(G.disc(76, 81, 4.4, F, P), { tone: "hi", crease: "faint" }));
    out.push(L(G.circleOf(F, 81, 1.4, P, 16), { tone: "lo" }));
  }
  out.push(D([at([-296, 72, 18]), at([-212, 72, 18]), at([-296, 72, 54]), at([-212, 72, 54])], { size: 0.5 }));
  return out.join("");
}

// lead screw (top) and feed rod (below), from the gearbox to the end bracket
function screws() {
  const out = [];
  const lead = alongX(56, 40);
  out.push(S(G.disc(-208, 240, 4.5, lead, P), { tone: "mid", crease: "faint" }));
  const thread = [];
  for (let x = -204; x < 238; x += 3) thread.push(G.arcOf(lead, x, 4.5, P, { steps: 10 }));
  out.push(L(thread.join(""), { tone: "lo" }));
  const feed = alongX(56, 24);
  out.push(S(G.disc(-208, 240, 3.5, feed, P), { tone: "mid", crease: "faint" }));
  out.push(L(G.arcOf(feed, 0, 3.5, P) + G.arcOf(feed, 120, 3.5, P), { tone: "faint" }));
  return out.join("");
}

// ---------- headstock ----------
function headstock() {
  const out = [];
  // belt guard on the left end
  const guard = { x: -318, y: -48, w: 18, d: 96, r: 8 };
  out.push(S(k.slabOf(guard, 66, 132, P, 8, 0.8), { tone: "mid" }));
  out.push(L(k.sideSeam(guard, 182, P, 8), { tone: "faint" }));
  out.push(D([at([-309, 48, 120]), at([-309, 48, 76])], { size: 0.5 }));
  out.push(S(k.slabOf(HEAD, BED_TOP, HEAD_TOP - BED_TOP, P, 5, 1.2), { tone: "mid" }));
  // lid
  const lid = k.insetPlan(HEAD, 6);
  out.push(L(k.planOutline(lid, HEAD_TOP, P, 5), { tone: "faint" }));
  out.push(D(k.corners(lid, 4).map(([x, y]) => at([x, y, HEAD_TOP])), { size: 0.5 }));
  out.push(S(k.cylinder(-200, -20, 7, HEAD_TOP, 5, P, 24, 0.4), { tone: "mid" }));
  out.push(L(k.knurl(-200, -20, 7, HEAD_TOP + 1, HEAD_TOP + 5, 24, P), { tone: "lo" }));
  // speed chart and front controls
  const y = HEAD.y + HEAD.d;
  out.push(frontPlate(-292, -238, y, 150, 194));
  out.push(rules(-288, -242, y + 1.4, [157, 162, 167, 172, 177, 182, 187]));
  out.push(k.faceTextSvg(k.sideMatrix([-265, y + 1.4], 189.5, P, "left"), "giri/min", { size: 3, tone: "lo", anchor: "middle" }));
  // speed dial with pointer
  const dial = alongY(-205, 172);
  out.push(S(G.disc(y, y + 3, 15, dial, P), { tone: "mid" }));
  out.push(S(G.disc(y + 3, y + 9, 10, dial, P), { tone: "hi", crease: "faint", inner: L(G.arcOf(dial, y + 6, 10, P), { tone: "faint" }) }));
  const ticks = [];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI * (1.25 - i * 0.1875);
    ticks.push(k.segment(G.pointOf(dial, y + 3, 11.4, a), G.pointOf(dial, y + 3, i % 4 === 0 ? 14.6 : 13.4, a), P));
  }
  out.push(L(ticks.join(""), { tone: "lo" }));
  out.push(L(k.segment(G.pointOf(dial, y + 9, 0, 0), G.pointOf(dial, y + 9, 8.6, Math.PI * 0.68), P), { tone: "hi" }));
  out.push(D([at(G.pointOf(dial, y + 9, 0, 0))], { size: 0.8, tone: "hi" }));
  // switch box with start and stop buttons
  const sw = { x: -290, y, w: 36, d: 10, r: 2 };
  out.push(S(k.slabOf(sw, 92, 36, P, 3, 0.5), { tone: "mid" }));
  for (const [z, tone] of [[118, "hi"], [102, "lo"]]) {
    const F = alongY(-272, z);
    out.push(S(G.disc(y + 10, y + 12, 6, F, P), { tone: "mid" }));
    out.push(S(G.solidOf([[y + 12, 4.4], [y + 15, 4.4], [y + 16, 3, 1], [y + 16.4, 0.8, 1]], F, P), { tone }));
  }
  // forward / reverse lever
  const lever = alongY(-205, 118);
  out.push(S(G.disc(y, y + 5, 8, lever, P), { tone: "mid" }));
  out.push(S(G.disc(y + 5, y + 22, 1.8, lever, P), { tone: "mid", crease: "none" }));
  out.push(S(G.sphereOf([-205, y + 25, 118], 4.2, P), { tone: "hi" }));
  // oil sight glass
  const glass = alongY(-235, 84);
  out.push(S(G.disc(y, y + 2.4, 7, glass, P), { tone: "mid" }));
  out.push(S(G.disc(y + 2.4, y + 3.4, 5, glass, P), { tone: "lo", crease: "none" }));
  out.push(L(k.segment(G.pointOf(glass, y + 3.4, 5, Math.PI / 2 + 0.6), G.pointOf(glass, y + 3.4, 5, Math.PI / 2 - 0.6 + Math.PI), P), { tone: "faint" }));
  // spindle bearing cover on the right face, spindle nose, chuck back plate and body
  out.push(S(G.disc(-165, -162, 36, SPINDLE, P), { tone: "mid" }));
  out.push(D(G.dotsOf(SPINDLE, -162, 32, 6, P, { all: true }), { size: 0.5 }));
  out.push(S(G.disc(-162, -155, 26, SPINDLE, P), { tone: "mid", crease: "faint" }));
  out.push(D(G.dotsOf(SPINDLE, -155, 22, 6, P, { all: true, phase: 0.3 }), { size: 0.5 }));
  out.push(S(G.disc(-155, -148, 46, SPINDLE, P), { tone: "mid" }));
  out.push(S(G.solidOf([[-148, 50], [-109, 50], [-105, 46]], SPINDLE, P), { tone: "mid", inner: L(G.arcOf(SPINDLE, -128, 50, P), { tone: "faint" }) }));
  out.push(L(G.circleOf(SPINDLE, M.x0, 18, P), { tone: "lo" }));
  return out.join("");
}

// ---------- carriage: everything below the work ----------
const SADDLE = { x: -40, y: -58, w: 80, d: 130, r: 2 };
const APRON = { x: -34, y: 49, w: 68, d: 23, r: 2 };
function carriageLow() {
  const out = [halo(k.insetPlan(SADDLE, 4), 64, 0.1, 4)];
  out.push(S(k.slabOf(APRON, 16, 48, P, 3, 0.6), { tone: "mid" }));
  out.push(L(k.sideSeam(APRON, 20, P, 3), { tone: "faint" }));
  out.push(D([at([-30, 72, 60]), at([30, 72, 60]), at([-30, 72, 22]), at([30, 72, 22])], { size: 0.5 }));
  // half-nut lever and feed knob on the apron
  const nut = alongY(-18, 34);
  out.push(S(G.disc(72, 75, 5, nut, P), { tone: "mid" }));
  out.push(S(k.slabOf({ x: -19.6, y: 75, w: 3.2, d: 10, r: 1 }, 32.4, 3.2, P, 2), { tone: "mid", crease: "none" }));
  out.push(S(G.sphereOf([-18, 87, 34], 3.2, P), { tone: "hi" }));
  const knob = alongY(-18, 52);
  out.push(S(G.disc(72, 74, 4.6, knob, P), { tone: "mid" }));
  out.push(S(G.disc(74, 79, 3.4, knob, P), { tone: "hi", crease: "faint" }));
  // saddle riding on the ways
  out.push(S(k.slabOf(SADDLE, 64, 12, P, 3, 0.8), { tone: "mid" }));
  out.push(L(k.sideSeam(SADDLE, 67, P, 3), { tone: "faint" }));
  out.push(D([[-34, -52], [34, -52], [-34, 66], [34, 66]].map(([x, y]) => at([x, y, 76])), { size: 0.5 }));
  // oil cup on the saddle wing
  out.push(S(k.cylinder(30, 60, 2.6, 76, 4, P, 16), { tone: "mid" }));
  out.push(S(k.cylinder(30, 60, 3.2, 80, 1.4, P, 16), { tone: "hi" }));
  return out.join("");
}
// the cross slide, its handwheel and the compound: they move with the depth of cut
function crossLow() {
  const out = [];
  const cross = { x: -34, y: -34, w: 40, d: 114, r: 1.5 };
  out.push(S(k.slabOf(cross, 76, 10, P, 3, 0.6), { tone: "mid" }));
  out.push(L(k.lineOnTop([cross.x + 4, cross.y], [cross.x + 4, cross.y + cross.d], 86, P) + k.lineOnTop([cross.x + cross.w - 4, cross.y], [cross.x + cross.w - 4, cross.y + cross.d], 86, P), { tone: "faint" }));
  const screw = alongY(-14, 81);
  out.push(S(G.disc(80, 86, 4, screw, P), { tone: "mid" }));
  // graduated collar
  out.push(S(G.disc(86, 90, 9, screw, P), { tone: "hi", crease: "faint", inner: L(G.arcOf(screw, 88, 9, P), { tone: "faint" }) }));
  const marks = [];
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    if (G.facingOf(screw, a, P) < 0.25) continue;
    marks.push(k.segment(G.pointOf(screw, 86, 9, a), G.pointOf(screw, i % 5 === 0 ? 88 : 87.2, 9, a), P));
  }
  out.push(L(marks.join(""), { tone: "lo" }));
  out.push(wheelYSvg(-14, 90, 81, 12, 0.4, k, G, P));
  // compound slide
  const comp = { x: -36, y: 21, w: 36, d: 38, r: 1.5 };
  out.push(S(k.cylinder(-18, 40, 17, 86, 3, P, 40), { tone: "mid" }));
  out.push(S(k.slabOf(comp, 89, 11, P, 3, 0.6), { tone: "mid" }));
  out.push(L(k.sideSeam(comp, 94, P, 3), { tone: "faint" }));
  return out.join("");
}
// above the work: tool and four-way tool post
function toolHigh() {
  const out = [];
  const tipY = M.r0;
  // tool post block, the tool shank clamped on top of it, the carbide insert at its tip
  const post = { x: -31, y: tipY + 12, w: 30, d: 28, r: 1.5 };
  out.push(S(k.slabOf(post, 100, AX - 10 - 100, P, 3, 0.8), { tone: "mid" }));
  out.push(L(k.sideSeam(post, 112, P, 3), { tone: "faint" }));
  const shank = { x: -27, y: tipY + 3, w: 10, d: 33, r: 0.5 };
  out.push(S(k.slabOf(shank, AX - 10, 10, P, 2, 0.3), { tone: "mid" }));
  out.push(S(k.extrude([[M.tip, tipY], [-21, tipY + 1.6], [-19, tipY + 11], [-27.5, tipY + 9]], AX - 3, 3, P, { bevel: 0.3 }), { tone: "hi", lit: true }));
  out.push(D([at([-24.6, tipY + 5, AX])], { size: 0.6, tone: "lo" }));
  const plate = { x: -31, y: tipY + 25, w: 30, d: 14, r: 1.2 };
  out.push(S(k.slabOf(plate, AX, 5, P, 2, 0.4), { tone: "mid" }));
  for (const x of [-22, -10]) {
    out.push(S(k.cylinder(x, tipY + 32, 3.4, AX + 5, 3, P, 16), { tone: "mid" }));
    out.push(L(k.lineOnTop([x - 2.2, tipY + 32], [x + 2.2, tipY + 32], AX + 8, P), { tone: "lo" }));
  }
  return out.join("");
}

// ---------- tailstock ----------
function tailstock() {
  const out = [];
  const foot = { x: TAIL_X - 2, y: -44, w: 88, d: 88, r: 2 };
  out.push(halo(k.insetPlan(foot, 3), 64, 0.1, 4));
  out.push(S(k.slabOf(foot, 64, 12, P, 3, 0.8), { tone: "mid" }));
  out.push(D([[foot.x + 5, 38], [foot.x + foot.w - 5, 38]].map(([x, y]) => at([x, y, 76])), { size: 0.5 }));
  // clamp lever on the base
  out.push(S(k.cylinder(TAIL_X + 70, 30, 4, 76, 3, P, 16), { tone: "mid" }));
  out.push(S(k.slabOf({ x: TAIL_X + 68.6, y: 30, w: 2.8, d: 22, r: 1.2 }, 77, 2.6, P, 2), { tone: "mid", crease: "none" }));
  out.push(S(G.sphereOf([TAIL_X + 70, 54, 78.3], 3, P), { tone: "hi" }));
  // live centre and quill
  out.push(S(G.solidOf([[M.x1 + 0.6, 1.2], [M.x1 + 10, 7], [M.x1 + 22, 7], [M.x1 + 22, 10], [M.x1 + 36, 10], [M.x1 + 36, 8], [120, 8]], SPINDLE, P), { tone: "hi", crease: "lo", inner: L(G.arcOf(SPINDLE, M.x1 + 29, 10, P), { tone: "faint" }) }));
  out.push(S(G.disc(118, TAIL_X + 6, 13, SPINDLE, P), { tone: "hi", crease: "lo" }));
  const quillTicks = [k.segment(G.pointOf(SPINDLE, 118, 13, 0.55), G.pointOf(SPINDLE, TAIL_X + 6, 13, 0.55), P)];
  for (let x = 122; x < TAIL_X + 4; x += 4) quillTicks.push(k.segment(G.pointOf(SPINDLE, x, 13, 0.55), G.pointOf(SPINDLE, x, 13, (x - 122) % 20 === 0 ? 0.85 : 0.72), P));
  out.push(L(quillTicks.join(""), { tone: "lo" }));
  // body
  const body = { x: TAIL_X + 6, y: -30, w: 72, d: 60, r: 4 };
  out.push(S(k.slabOf(body, 76, 98, P, 4, 1), { tone: "mid" }));
  out.push(L(k.sideSeam(body, 98, P, 4), { tone: "faint" }));
  // quill lock on top
  out.push(S(k.cylinder(TAIL_X + 24, 0, 5, 174, 4, P, 20), { tone: "mid" }));
  out.push(S(k.slabOf({ x: TAIL_X + 22.6, y: 0, w: 2.8, d: 20, r: 1.2 }, 176, 2.8, P, 2), { tone: "mid", crease: "none" }));
  out.push(S(G.sphereOf([TAIL_X + 24, 21, 177.4], 3, P), { tone: "hi" }));
  out.push(D([[TAIL_X + 12, -24], [TAIL_X + 72, -24], [TAIL_X + 72, 24]].map(([x, y]) => at([x, y, 174])), { size: 0.5 }));
  // handwheel on the end
  out.push(S(G.disc(TAIL_X + 78, TAIL_X + 90, 6, SPINDLE, P), { tone: "mid" }));
  const F = SPINDLE;
  const s0 = TAIL_X + 90;
  out.push(S(G.ringBand(s0, s0 + 5, 18, 23, F, P), { tone: "mid" }));
  for (let i = 0; i < 3; i++) {
    const a = 0.5 + (i * 2 * Math.PI) / 3;
    const d = [Math.cos(a), Math.sin(a)];
    const t = [-d[1], d[0]];
    const p = (r, w) => [d[0] * r + t[0] * w, d[1] * r + t[1] * w];
    out.push(S(G.prismOf(F, [p(4, -1.3), p(18.2, -1.3), p(18.2, 1.3), p(4, 1.3)], s0 + 1.2, s0 + 3.6, P), { tone: "mid", crease: "none" }));
  }
  out.push(S(G.disc(s0 - 0.5, s0 + 6, 5, F, P), { tone: "mid" }));
  const h = G.pointOf(F, 0, 20.5, 0.5 + Math.PI / 3);
  out.push(S(G.solidOf([[s0 + 5, 2], [s0 + 15, 2.6], [s0 + 17, 2, 1], [s0 + 17.6, 0.8, 1]], G.frameOf([0, h[1], h[2]], [1, 0, 0], [0, 0, 1], [0, 1, 0]), P), { tone: "hi" }));
  return out.join("");
}

// ---------- assemble ----------
const ANGLE0 = 0.35;
const cuts0 = [{ rT: M.passes[0], b: M.x1 + 10 }];
const svg = k.figureSvg({
  width: WIDTH,
  height: HEIGHT,
  label:
    "Un tornio parallelo da banco, in assonometria. A sinistra la testa motrice con il mandrino autocentrante a tre griffe che stringe un tondo d'acciaio; a destra la contropunta con il punto rotante che ne sostiene l'estremità. Il carro scorre sulle guide del bancale e porta la slitta trasversale, la torretta e l'utensile, che a ogni passata riduce il diametro del pezzo.",
  body: [
    base(),
    bed(),
    screws(),
    headstock(),
    `<g data-part="face">${faceSvg(ANGLE0, k, G, P, M)}</g>`,
    `<g data-part="jaws-back">${jawsSvg(ANGLE0, "back", k, G, P, M)}</g>`,
    `<g data-part="carriage" transform="${k.translateAlong(P, [M.cMax, 0, 0])}">${carriageLow()}<g data-part="wheel">${wheelYSvg(14, 72, 40, 15, 0, k, G, P)}</g><g data-part="cross">${crossLow()}</g></g>`,
    `<g data-part="work">${workpieceSvg(cuts0, k, G, P, M)}</g>`,
    `<g data-part="jaws-front">${jawsSvg(ANGLE0, "front", k, G, P, M)}</g>`,
    `<g data-part="tool" transform="${k.translateAlong(P, [M.cMax, 0, 0])}">${toolHigh()}</g>`,
    tailstock(),
  ],
});

// The lathe module, scoped so its helpers don't collide with the kit's.
const latheScript = () => {
  const source = readFileSync(join(HERE, "../../kit/lathe.mjs"), "utf8").replace(/^import .*$/m, "").replace(/^export /gm, "");
  return `const G = (() => {\n${source}\nreturn { frameOf, pointOf, radialOf, viewOf, dot3, solidOf, disc, ringBand, prismOf, circleOf, arcOf, sphereOf };\n})();\n`;
};

const live = `
const P = ${JSON.stringify(P)};
const M = ${JSON.stringify(M)};
const k = { solidSvg, lineSvg, dotsSvg, segment, iso };
${profileOf.toString()}
${workpieceSvg.toString()}
${jawsSvg.toString()}
${faceSvg.toString()}
${wheelYSvg.toString()}
const stage = document.querySelector(".iso-stage");
const svg = stage.querySelector("svg");
const part = (name) => svg.querySelector('[data-part="' + name + '"]');
const [face, jawsBack, carriage, wheel, cross, work, jawsFront, tool] = ["face", "jaws-back", "carriage", "wheel", "cross", "work", "jaws-front", "tool"].map(part);
const readout = document.querySelector("[data-readout]");
const still = matchMedia("(prefers-reduced-motion: reduce)");
const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));
const VISUAL_REV = 0.45;     // giri/s mostrati (il vero mandrino fa 1200/60 = 20 giri/s)
const LAPSE = 10;            // il carro avanza 10 volte più veloce del vero
const FEED = (M.feed * M.rpm / 60) * LAPSE; // mm/s sullo schermo
const tipOf = (c) => c + M.tip;
let c = M.cMax, cTarget = M.cMax, dy = 0, theta = ${ANGLE0};
let done = [], pass = 0, cur = { rFrom: M.r0, rT: M.passes[0], b: M.x1 + 10 };
let fade = 1, fading = 0, dwell = 0.8;
let frame = 0, last = 0, touring = true, visible = false, idleTimer = 0, lastWork = "";
const finished = () => cur.b <= tipOf(M.cMin) + 0.6;
const dyTarget = () => (finished() ? cur.rFrom + 3 : cur.rT) - M.r0;
function advance() {
  done.push({ rT: cur.rT, b: cur.b });
  pass += 1;
  if (pass < M.passes.length) { cur = { rFrom: cur.rT, rT: M.passes[pass], b: M.x1 + 10 }; dwell = 0.8; }
  else fading = -1;
}
function fmt(v) { return String(Math.round(v)).replace("-", "\\u2212"); }
function draw() {
  carriage.setAttribute("transform", translateAlong(P, [c, 0, 0]));
  cross.setAttribute("transform", translateAlong(P, [0, dy, 0]));
  tool.setAttribute("transform", translateAlong(P, [c, dy, 0]));
  wheel.innerHTML = wheelYSvg(14, 72, 40, 15, -(c - M.cMax) / 6, k, G, P);
  face.innerHTML = faceSvg(theta, k, G, P, M);
  jawsBack.innerHTML = jawsSvg(theta, "back", k, G, P, M);
  jawsFront.innerHTML = jawsSvg(theta, "front", k, G, P, M);
  const cuts = [...done, cur].filter((cut) => cut.b <= M.x1 + 1);
  const key = JSON.stringify(cuts.map((cut) => [cut.rT, Math.round(cut.b * 4) / 4]));
  if (key !== lastWork) { work.innerHTML = workpieceSvg(cuts, k, G, P, M); lastWork = key; }
  work.style.opacity = fade.toFixed(3);
  const tip = tipOf(c);
  const D0 = 2 * cur.rFrom, D1 = 2 * cur.rT;
  const vc = Math.PI * D0 * M.rpm / 1000;
  let text;
  if (fading) text = "finito \\u00d8" + 2 * M.passes[M.passes.length - 1] + " \\u00b7 nuovo grezzo \\u00d8" + 2 * M.r0;
  else if (finished()) text = "passata " + (pass + 1) + "/" + M.passes.length + " finita \\u00b7 carro a destra";
  else text = (pass + 1) + "/" + M.passes.length + " \\u00b7 \\u00d8" + D0 + "\\u2192\\u00d8" + D1 + " \\u00b7 Vc " + vc.toFixed(0) + " m/min \\u00b7 Z " + fmt(Math.min(0, tip - M.x1));
  if (readout.textContent !== text) readout.textContent = text;
  stage.setAttribute("aria-valuenow", String(Math.round(c)));
  stage.setAttribute("aria-valuetext", text);
}
function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
  last = now;
  const calm = still.matches;
  if (!calm) theta += dt * VISUAL_REV * Math.PI * 2;
  // depth of cut: the cross slide feeds in, or backs off once the pass is done
  const want = dyTarget();
  dy = calm ? want : dy + (want - dy) * (1 - Math.exp(-dt / 0.18));
  if (Math.abs(want - dy) < 0.01) dy = want;
  if (fading) {
    fade = clamp(fade + fading * dt / 0.45, 0, 1);
    if (fading < 0 && fade === 0) { done = []; pass = 0; cur = { rFrom: M.r0, rT: M.passes[0], b: M.x1 + 10 }; fading = 1; lastWork = ""; dwell = 1; }
    else if (fading > 0 && fade === 1) fading = 0;
  }
  if (touring && !fading) {
    if (finished()) cTarget = M.cMax;
    else if (dwell > 0) dwell -= dt;
    else if (dy === want) cTarget = Math.max(M.cMin, cTarget - FEED * dt);
  }
  const cutting = !finished() && !fading && tipOf(c) <= M.x1 + 0.5;
  const ease = touring && cutting ? 0.06 : 0.3;
  c = calm ? cTarget : c + (cTarget - c) * (1 - Math.exp(-dt / ease));
  if (Math.abs(cTarget - c) < 0.01) c = cTarget;
  // the tool removes material only while it is fed in to the pass radius
  if (!fading && !finished() && Math.abs(dy - (cur.rT - M.r0)) < 0.05) cur.b = Math.min(cur.b, tipOf(c));
  if (!fading && finished() && c >= M.cMax - 0.5 && Math.abs(dy - dyTarget()) < 0.05) advance();
  draw();
  frame = visible ? requestAnimationFrame(tick) : 0;
}
const run = () => { if (!frame && visible) { last = 0; frame = requestAnimationFrame(tick); } };
const steer = (next) => { touring = false; cTarget = clamp(next, M.cMin, M.cMax); clearTimeout(idleTimer); idleTimer = setTimeout(() => { touring = !still.matches; run(); }, 3600); run(); };
new IntersectionObserver((entries) => { visible = entries[entries.length - 1].isIntersecting; if (visible) run(); }, { rootMargin: "120px 0px" }).observe(stage);
if (still.matches) touring = false;
stage.addEventListener("pointermove", (event) => {
  const box = svg.getBoundingClientRect();
  const share = clamp(((event.clientX - box.left) / box.width - 0.3) / 0.45, 0, 1);
  steer(M.cMin + share * (M.cMax - M.cMin));
});
stage.addEventListener("keydown", (event) => {
  let to = null;
  if (event.key === "ArrowLeft" || event.key === "ArrowDown") to = cTarget - 10;
  if (event.key === "ArrowRight" || event.key === "ArrowUp") to = cTarget + 10;
  if (event.key === "Home") to = M.cMin;
  if (event.key === "End") to = M.cMax;
  if (to === null) return;
  event.preventDefault();
  steer(to);
});
draw();
`;

const vc0 = ((Math.PI * 2 * M.r0 * M.rpm) / 1000).toFixed(0);
const body = k.plateHtml({
  fig: "Fig 1",
  title: "Tornio parallelo",
  hint: "Passa il mouse per muovere il carro",
  readout: `1/${M.passes.length} · Ø${2 * M.r0}→Ø${2 * M.passes[0]} · Vc ${vc0} m/min · Z 0`,
  keys: [
    { mark: "lit", label: "Utensile: fermo nella rotazione, avanza con il carro e asporta il truciolo" },
    { mark: "raised", label: "Pezzo: tondo Ø30 tra autocentrante e contropunta, tornito a Ø26 e poi a Ø22" },
  ],
  caption:
    `Il mandrino fa girare il pezzo a ${M.rpm} giri/min (moto di taglio); il carro porta l'utensile verso la testa a ${M.feed.toFixed(2).replace(".", ",")} mm/giro (moto di avanzamento); la slitta trasversale fissa la profondità di passata, 2 mm sul raggio. Velocità di taglio Vc = π·D·n/1000: ${vc0} m/min su Ø30, 98 su Ø26. A fine passata l'utensile arretra, il carro torna indietro e la slitta avanza per la passata successiva. Il moto è rallentato per l'occhio: il mandrino gira 45 volte più piano del vero, il carro avanza 10 volte più in fretta.`,
  body: `<div class="iso-stage" tabindex="0" role="slider" aria-label="Tornio parallelo: le frecce spostano il carro lungo il bancale" aria-valuemin="${M.cMin}" aria-valuemax="${M.cMax}" aria-valuenow="${M.cMax}">${svg}</div>`,
});

const file = theme === "light" ? "tornio-parallelo-light.html" : "tornio-parallelo.html";
const page = k.pageHtml({ title: "Tornio parallelo", theme, body, script: kitScript() + latheScript() + live, width: 760 }).replace('<html lang="en">', '<html lang="it">');
writeFileSync(join(HERE, file), page);
console.log("wrote", file, Math.round(page.length / 1024) + " KB");
