// Pure model and the parts that are rebuilt every frame.
// Every function here takes the kit (k), the lathe module (G) and the camera (P) as arguments,
// so the same source runs in the build (Node) and, via toString(), in the page.

export const MODEL = {
  rpm: 1200, // mandrino, giri/min
  feed: 0.1, // avanzamento, mm/giro
  r0: 15, // grezzo Ø30
  passes: [13, 11], // Ø26, Ø22: profondità di passata 2 mm
  x0: -105, // faccia del mandrino autocentrante
  x1: 60, // estremità del pezzo, sul centro della contropunta
  tip: -32, // punta dell'utensile rispetto al centro del carro
  cMin: -53, // carro tutto a sinistra: punta a -85, 10 mm dalle griffe
  cMax: 98, // carro a riposo: punta a 66, oltre l'estremità
  axisZ: 150, // altezza punte
};

// Radius of the turned piece along x: every pass removes everything outside
// its envelope (flat at the tip radius behind the tip, a 45° flank ahead of it).
export function profileOf(cuts, r0, x0, x1) {
  const env = (x) => cuts.reduce((r, { rT, b }) => Math.min(r, x >= b ? rT : rT + (b - x)), r0);
  const xs = [x0, x1 - 1];
  for (const { rT, b } of cuts) {
    xs.push(b, b - (r0 - rT));
    for (const other of cuts) if (other.rT > rT) xs.push(b - (other.rT - rT));
  }
  const sorted = [...new Set(xs.filter((x) => x >= x0 && x <= x1 - 1).map((x) => Math.round(x * 1000) / 1000))].sort((a, b) => a - b);
  const points = sorted.map((x) => [x, env(x)]);
  const end = env(x1 - 1);
  points.push([x1, end - 1]);
  const out = [];
  for (const point of points) {
    while (out.length >= 2) {
      const [a, b] = [out[out.length - 2], out[out.length - 1]];
      const cross = (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
      if (Math.abs(cross) < 1e-6) out.pop();
      else break;
    }
    out.push(point);
  }
  return out;
}

export function workpieceSvg(cuts, k, G, P, M) {
  const F = G.frameOf([0, 0, M.axisZ], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  const profile = profileOf(cuts, M.r0, M.x0, M.x1);
  const first = profile.findIndex(([, r]) => r < M.r0 - 1e-6);
  const out = [];
  if (first <= 0 || first === profile.length - 1) {
    out.push(k.solidSvg(G.solidOf(profile, F, P), { tone: "mid", crease: "lo" }));
  } else {
    const raw = profile.slice(0, first);
    const cut = profile.slice(first - 1);
    out.push(k.solidSvg(G.solidOf(raw, F, P), { tone: "mid", crease: "lo" }));
    out.push(k.solidSvg(G.solidOf(cut, F, P), { tone: "hi", crease: "lo" }));
  }
  return out.join("");
}

// The three jaws of the chuck, split into those behind the piece and those in front of it.
export function jawsSvg(theta, side, k, G, P, M) {
  const F = G.frameOf([0, 0, M.axisZ], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  const V = G.viewOf(P);
  const out = [];
  for (let i = 0; i < 3; i++) {
    const a = theta + (i * 2 * Math.PI) / 3;
    const d = [Math.cos(a), Math.sin(a)];
    const t = [-d[1], d[0]];
    const facing = G.dot3(G.radialOf(F, a), V) > 0 ? "front" : "back";
    if (facing !== side) continue;
    const at = (r, w) => [d[0] * r + t[0] * w, d[1] * r + t[1] * w];
    const w = 6.5;
    out.push(k.solidSvg(G.prismOf(F, [at(M.r0, -w), at(41, -w), at(41, w), at(M.r0, w)], M.x0, M.x0 + 9, P), { tone: "mid", crease: "faint" }));
    out.push(k.solidSvg(G.prismOf(F, [at(27, -w), at(41, -w), at(41, w), at(27, w)], M.x0 + 9, M.x0 + 14, P), { tone: "mid", crease: "faint" }));
    const grip = [19, 22, 25].map((r) => k.segment([F.o[0] + M.x0 + 9, F.o[1] + at(r, -w)[1], F.o[2] + at(r, -w)[0]], [F.o[0] + M.x0 + 9, F.o[1] + at(r, w)[1], F.o[2] + at(r, w)[0]], P)).join("");
    out.push(k.lineSvg(grip, { tone: "faint" }));
  }
  return out.join("");
}

// Chuck face markings that turn with the spindle: jaw slots and the three key sockets.
export function faceSvg(theta, k, G, P, M) {
  const F = G.frameOf([0, 0, M.axisZ], [1, 0, 0], [0, 0, 1], [0, 1, 0]);
  const s = M.x0;
  const lines = [];
  for (let i = 0; i < 3; i++) {
    const a = theta + (i * 2 * Math.PI) / 3;
    const d = [Math.cos(a), Math.sin(a)];
    const t = [-d[1], d[0]];
    for (const w of [-7.5, 7.5]) {
      const p = (r) => {
        const along = Math.sqrt(Math.max(0, r * r - w * w));
        return [F.o[0] + s, F.o[1] + d[1] * along + t[1] * w, F.o[2] + d[0] * along + t[0] * w];
      };
      lines.push(k.segment(p(18), p(46), P));
    }
  }
  const sockets = [];
  for (let i = 0; i < 3; i++) {
    const a = theta + Math.PI / 3 + (i * 2 * Math.PI) / 3;
    const centre = G.pointOf(F, s, 35, a);
    sockets.push(G.circleOf(G.frameOf(centre, [1, 0, 0], [0, 0, 1], [0, 1, 0]), 0, 3, P, 20));
  }
  return k.lineSvg(lines.join(""), { tone: "lo" }) + k.lineSvg(sockets.join(""), { tone: "mid" });
}

// A handwheel whose axis is world y, turned to `angle`; rim, spokes, hub and handle.
export function wheelYSvg(cx, y0, cz, r, angle, k, G, P) {
  const F = G.frameOf([cx, 0, cz], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
  const out = [];
  out.push(k.solidSvg(G.ringBand(y0, y0 + 4, r - 3.4, r, F, P), { tone: "mid", crease: "faint" }));
  for (let i = 0; i < 3; i++) {
    const a = angle + (i * 2 * Math.PI) / 3;
    const d = [Math.cos(a), Math.sin(a)];
    const t = [-d[1], d[0]];
    const at = (rr, w) => [d[0] * rr + t[0] * w, d[1] * rr + t[1] * w];
    out.push(k.solidSvg(G.prismOf(F, [at(3, -1.1), at(r - 3.6, -1.1), at(r - 3.6, 1.1), at(3, 1.1)], y0 + 1, y0 + 3, P), { tone: "mid", crease: "none" }));
  }
  out.push(k.solidSvg(G.disc(y0 - 0.5, y0 + 5, 4.2, F, P), { tone: "mid", crease: "faint" }));
  const h = G.pointOf(F, 0, r - 1.7, angle + Math.PI / 3);
  const H = G.frameOf([h[0], 0, h[2]], [0, 1, 0], [1, 0, 0], [0, 0, 1]);
  out.push(k.solidSvg(G.solidOf([[y0 + 4, 1.6], [y0 + 13, 2.2], [y0 + 15, 1.6, 1], [y0 + 15.6, 0.6, 1]], H, P), { tone: "hi", crease: "faint" }));
  return out.join("");
}
