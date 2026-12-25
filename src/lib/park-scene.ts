import { DOODLES, PARK_FRIENDS, SCRAPS, loosePick, type Friend } from "./park-friends";

/**
 * Bewegte Szene hinter den Monitortexten. Alle Längen sind Hundertstel der Bühnenbreite (wie cqw).
 * Die Figuren sind die unveränderten Zeichnungen auf einem feinen Netz, das sich an Gelenken biegt.
 */
const STAGE_H = 56.25;
const TAU = Math.PI * 2;
const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** Zufällige Wartezeit: oft kurz, manchmal lang, nie im Takt */
const gap = (average: number) => -Math.log(1 - Math.random() * 0.98) * average;

type Pose = { t: number; joy: number; look: number };
type Motion = (pose: Pose) => number;
type Point = [number, number];
type Bone = { x: number; y: number; weight: (x: number, y: number) => number; turn?: Motion; lift?: Motion };
type Texture = { tex: WebGLTexture; w: number; h: number };
type Mesh = { px: Float32Array; uv: Float32Array; index: Uint16Array; weights: Float32Array[]; bones: Bone[] };
/** Lage einer Figur: Quellpunkt (ax, ay) liegt auf (x, y), gedreht und skaliert */
type Place = { x: number; y: number; ax: number; ay: number; scale: number; turn?: number; alpha?: number; flip?: boolean };

const wave = (speed: number, phase = 0): Motion => ({ t }) => Math.sin(TAU * (t * speed + phase));
/** Biegt weich vom Gelenk zur Spitze; Maße in Punkten der Originalzeichnung */
function limb(joint: Point, tip: Point, radius: number, degrees: number, motion: Motion, only: (x: number, y: number) => number = () => 1): Bone {
  const dx = tip[0] - joint[0], dy = tip[1] - joint[1], length = Math.hypot(dx, dy), ux = dx / length, uy = dy / length;
  return { x: joint[0], y: joint[1], turn: (p) => degrees * motion(p), weight: (x, y) => {
    const a = ((x - joint[0]) * ux + (y - joint[1]) * uy) / length, b = Math.abs((y - joint[1]) * ux - (x - joint[0]) * uy);
    return smooth((a + 0.05) / 0.75) * (1 - smooth((b - radius) / (radius * 1.2))) * (1 - smooth((a - 1.2) / 0.6)) * only(x, y);
  } };
}

/* Das Axolotl: Körper (Ursprung 30/280) und freier Arm (Ursprung 200/1000) aus derselben Zeichnung */
const card = (x: number, y: number) => smooth((x - 735) / 45) * (1 - smooth((x - 1025) / 30)) * smooth((y - 865) / 30) * (1 - smooth((y - 1290) / 50));
const notCard = (x: number, y: number) => 1 - card(x, y);
const lively = (speed: number, phase = 0): Motion => (p) => Math.sin(TAU * (p.t * speed + phase)) * mix(0.55, 1.35, p.joy);
const horns: [Point, Point, number][] = [
  [[345, 790], [50, 815], 8], [[355, 690], [155, 455], 7], [[430, 570], [410, 290], 6], [[530, 590], [595, 395], 6],
  [[815, 600], [745, 395], -6], [[915, 610], [1045, 350], -6], [[960, 745], [1270, 590], -7], [[960, 840], [1205, 900], -8],
];
const AXO: Bone[] = [
  ...horns.map(([joint, tip, degrees], i) => limb(joint, tip, 46, degrees, lively(0.5, -0.07 * (i % 4)), notCard)),
  limb([885, 1570], [1400, 1565], 215, 9, lively(0.42, 0.1)),
  { x: 880, y: 1330, weight: card, turn: (p) => 4 * Math.sin(TAU * p.t * 0.33) },
  { x: 880, y: 1330, weight: card, lift: (p) => -14 * Math.max(0, Math.sin(TAU * p.t * 0.33)) },
  { x: 640, y: 960, weight: (x, y) => smooth((1030 - y) / 170) * notCard(x, y), turn: (p) => 1.6 * Math.sin(TAU * p.t * 0.21) + 4.5 * p.look },
  { x: 650, y: 1800, weight: (_, y) => smooth((1780 - y) / 1300), turn: (p) => 1.1 * Math.sin(TAU * p.t * 0.17) + 1.6 * p.look },
  { x: 650, y: 1800, weight: (_, y) => smooth((1780 - y) / 1300), lift: (p) => 8 * Math.sin(TAU * p.t * 0.6) },
];
const PIKACHU: Bone[] = [
  limb([400, 365], [95, 310], 62, 4.5, (p) => Math.max(0, Math.sin(TAU * 0.5 * p.t)) ** 2 * 1.4 - 0.3, (_, y) => 1 - smooth((y - 440) / 60)),
  limb([612, 335], [615, 75], 60, 7, (p) => 0.3 - Math.max(0, Math.sin(TAU * 0.5 * p.t + 0.8)) ** 2 * 1.4),
  limb([478, 1010], [420, 885], 36, 9, wave(0.5, 0.2)), limb([676, 990], [722, 865], 36, -9, wave(0.5, 0.2)),
  { x: 530, y: 650, weight: (x, y) => smooth((700 - y) / 110) * smooth((x - 300) / 60 + Math.max(0, 420 - y) / 60), turn: (p) => 4.5 * Math.sin(TAU * 0.22 * p.t) },
  { x: 530, y: 1000, weight: (x, y) => smooth((1000 - y) / 800) * smooth((x - 110) / 200), lift: (p) => 8 * Math.sin(TAU * p.t) },
];
const GENGAR: Bone[] = [
  limb([270, 350], [115, 40], 75, 9, wave(0.55)), limb([800, 350], [955, 40], 75, -9, wave(0.55)),
  limb([340, 270], [262, 85], 50, 6, wave(0.55, 0.15)), limb([735, 270], [825, 85], 50, -6, wave(0.55, 0.15)),
  limb([560, 975], [605, 1060], 45, 9, wave(0.55)),
  { x: 540, y: 1080, weight: (_, y) => smooth((1090 - y) / 900), lift: (p) => 11 * Math.sin(TAU * 1.1 * p.t) },
  { x: 540, y: 1080, weight: (_, y) => smooth((1090 - y) / 900), turn: (p) => 2.4 * Math.sin(TAU * 0.2 * p.t) },
];
const ARM_JOINT: Point = [462, 1062];

const INKS = ["#5ce5e9", "#5ce5e9", "#5ce5e9", "#ff8fb8", "#a98bff", "#f6c430", "#ffffff"];
type Doodle = { kind: string; scrap?: Texture; ink: number; x: number; y: number; size: number; speed: number; drift: number; phase: number; turn: number; spin: number; alpha: number; age: number; burst: boolean };
type Way = "ballon" | "karte" | "besuch" | "guck" | "frei";
type Guest = { friend: Friend; picture: Texture; mesh?: Mesh; label?: Texture; way: Way; t: number; greeted: boolean; lean: number; ink: number; aside: number; pace: number; stay: number; beat: number };
/** Wo die Figur und ein freier Streifen daneben liegen */
export type ParkRoom = { figure: { x: number; y: number; w: number; h: number }; lane: number; qr?: { x: number; top: number } };

export type ParkSceneOptions = { canvas: HTMLCanvasElement; room: () => ParkRoom | null; friends?: Friend[]; onReady: () => void; onLost: () => void };

/** Startet die Szene und gibt eine Funktion zum Beenden zurück. Ohne WebGL2 bleibt das stehende Bild. */
export function startParkScene({ canvas, room, friends = PARK_FRIENDS, onReady, onLost }: ParkSceneOptions): () => void {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return () => {};
  let running = true;
  let frame = 0;
  const pens = new Map<string, Texture[]>();
  const pictures = new Map<string, Promise<Texture>>();

  const program = link(gl);
  const at = gl.getUniformLocation(program, "at"), alphaAt = gl.getUniformLocation(program, "alpha");
  const points = gl.createBuffer(), coords = gl.createBuffer(), order = gl.createBuffer();
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, points); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, coords); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, order);
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

  function upload(source: HTMLImageElement | HTMLCanvasElement, w: number, h: number): Texture {
    const tex = gl!.createTexture();
    gl!.bindTexture(gl!.TEXTURE_2D, tex);
    gl!.pixelStorei(gl!.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, source);
    gl!.generateMipmap(gl!.TEXTURE_2D);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR_MIPMAP_LINEAR);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
    gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
    return { tex, w, h };
  }
  function picture(src: string): Promise<Texture> {
    let found = pictures.get(src);
    if (!found) {
      const image = new Image();
      image.src = src;
      found = image.decode().then(() => upload(image, image.naturalWidth, image.naturalHeight));
      // Nach einem Netzfehler beim nächsten Auftritt neu versuchen
      found.catch(() => pictures.delete(src));
      pictures.set(src, found);
    }
    return found;
  }
  function pen(kind: string, ink: number): Texture[] {
    const key = `${kind}${ink}`;
    let found = pens.get(key);
    if (!found) {
      found = [0, 1, 2].map((n) => upload(sketch(DOODLES[kind], INKS[ink], n), 100, 100));
      pens.set(key, found);
    }
    return found;
  }

  /** Zeichnet ein Netz. `source` rechnet Bildpunkte in Punkte der Originalzeichnung um. */
  function put(texture: Texture, mesh: Mesh, source: { x: number; y: number; unit: number }, place: Place, pose?: Pose) {
    const count = mesh.px.length / 2, out = new Float32Array(count * 2);
    const sin = Math.sin(place.turn ?? 0), cos = Math.cos(place.turn ?? 0);
    const now = pose ? mesh.bones.map((b) => { const a = (b.turn?.(pose) ?? 0) * Math.PI / 180; return [Math.cos(a) - 1, Math.sin(a), b.lift?.(pose) ?? 0]; }) : [];
    for (let i = 0; i < count; i++) {
      const sx = mesh.px[i * 2] * texture.w * source.unit + source.x, sy = mesh.px[i * 2 + 1] * texture.h * source.unit + source.y;
      let x = sx, y = sy;
      now.forEach(([c, s, lift], b) => {
        const w = mesh.weights[b][i];
        if (!w) return;
        const { x: jx, y: jy } = mesh.bones[b];
        x += w * (c * (sx - jx) - s * (sy - jy));
        y += w * (s * (sx - jx) + c * (sy - jy) + lift);
      });
      x = (x - place.ax) * place.scale * (place.flip ? -1 : 1); y = (y - place.ay) * place.scale;
      out[i * 2] = place.x + cos * x - sin * y;
      out[i * 2 + 1] = place.y + sin * x + cos * y;
    }
    gl!.bindTexture(gl!.TEXTURE_2D, texture.tex);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, points); gl!.bufferData(gl!.ARRAY_BUFFER, out, gl!.STREAM_DRAW);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, coords); gl!.bufferData(gl!.ARRAY_BUFFER, mesh.uv, gl!.STREAM_DRAW);
    gl!.bufferData(gl!.ELEMENT_ARRAY_BUFFER, mesh.index, gl!.STREAM_DRAW);
    gl!.uniform1f(alphaAt, place.alpha ?? 1);
    gl!.drawElements(gl!.TRIANGLES, mesh.index.length, gl!.UNSIGNED_SHORT, 0);
  }
  const flat = grid(1, 1, [], () => [0, 0]);
  const stamp = (texture: Texture, x: number, y: number, height: number, turn = 0, alpha = 1) =>
    put(texture, flat, { x: 0, y: 0, unit: 1 }, { x, y, ax: texture.w / 2, ay: texture.h / 2, scale: height / texture.h, turn, alpha });

  // Hintergrund: nicht im Takt, nicht im Raster, mal winzig, mal riesig
  const kinds = Object.keys(DOODLES).filter((k) => k !== "ballon" && k !== "hi");
  const scraps: Texture[] = [];
  function doodle(y: number): Doodle {
    const scrap = Math.random() < 0.17 ? scraps[Math.floor(Math.random() * scraps.length)] : undefined;
    const size = scrap ? rand(3.6, 8.5) : 2.4 + Math.min(12.5, gap(2.6));
    return { kind: kinds[Math.floor(Math.random() * kinds.length)], scrap, ink: Math.floor(Math.random() * INKS.length), x: rand(0, 100), y, size, speed: rand(0.9, 4.4) + size * 0.14, drift: rand(0.2, 4),
      phase: rand(0, 9), turn: rand(-Math.PI, Math.PI) * (Math.random() < 0.25 ? 1 : 0.25), spin: rand(-0.6, 0.6) * Math.random(), alpha: scrap ? 1 : size > 8 ? 0.85 : rand(0.75, 1), age: 0, burst: false };
  }
  const doodles = Array.from({ length: 26 }, () => doodle(rand(-2, STAGE_H + 14)));
  const sparks: Doodle[] = [];

  const nextFriend = loosePick(friends);
  const guests: Guest[] = [];
  let waiting = false, pause = rand(0.8, 3);
  async function invite() {
    if (!friends.length) return;
    waiting = true;
    const friend = nextFriend();
    try {
      const image = await picture(friend.src);
      if (!running) return;
      const chance = Math.random();
      const way: Way = friend.art === "aufkleber" ? "frei" : friend.art === "pikachu" ? "ballon" : friend.art === "gengar" ? (chance < 0.5 ? "besuch" : "guck")
        : chance < 0.36 ? "ballon" : chance < 0.68 ? "karte" : chance < 0.86 ? "besuch" : "guck";
      guests.push({ friend, picture: image, mesh: friend.art === "pikachu" ? pikaMesh : friend.art === "gengar" ? gengarMesh : undefined,
        label: friend.name ? upload(...ribbon(friend.name)) : undefined, way,
        t: 0, greeted: false, lean: rand(-1, 1), ink: Math.floor(rand(0, INKS.length)), aside: friend.art === "aufkleber" ? rand(-0.5, 3) : rand(-3.5, 2.5), pace: rand(0.72, 1.4), stay: rand(1.4, 4.5), beat: rand(0.6, 1.3) });
      pause = 1.2 + gap(4.2);
    } catch { pause = 5; } finally { waiting = false; }
  }
  const pikaMesh = grid(20, 26, PIKACHU, (u, v) => [66 + u * 684, 60 + v * 970]);
  const gengarMesh = grid(24, 26, GENGAR, (u, v) => [50 + u * 980, 10 + v * 1100]);
  const bodyMesh = grid(34, 38, AXO, (u, v) => [30 + u * 1399, 280 + v * 1560]);
  // Der freie Arm hängt mit der Schulter am Körper und folgt ihm.
  const armMesh = grid(1, 1, [], () => [0, 0]);
  const shoulder = AXO.map((b) => b.weight(...ARM_JOINT));

  let joy = 0, look = 0, arm = 0, hop = 9, solo = 6, clock = 0, last = 0, layout: ParkRoom | null = null, measured = -1;
  let body: Texture | null = null, hand: Texture | null = null;

  function drawGuest(g: Guest, d: number, area: ParkRoom): { x: number; y: number } | null {
    g.t += d;
    const step = Math.floor(clock * 12) / 12;
    const tall = g.friend.art === "gengar" ? 17 : 19;
    const pose = { t: step, joy: 0, look: 0 };
    const figure = (x: number, y: number, turn: number) => {
      // x/y ist die Mitte der Füße
      const art = g.friend.art, unit = art ? 1 / 0.7 : 1;
      const height = g.picture.h * unit, origin = art === "pikachu" ? [66, 60] : art === "gengar" ? [50, 10] : [0, 0];
      put(g.picture, g.mesh ?? flat, { x: origin[0], y: origin[1], unit }, { x, y, ax: origin[0] + g.picture.w * unit / 2, ay: origin[1] + height, scale: tall / height, turn }, g.mesh ? pose : undefined);
    };
    // Steht der QR-Code da, kommen alle dahinter hervor, damit nichts unter der Schrift liegt.
    const qr = area.qr, home = qr ? qr.x + g.aside * 0.5 : area.lane + g.aside;
    if (g.way === "besuch" || g.way === "guck") {
      // Hüpft wie eine Papierfigur hinter dem Axolotl hervor (oder taucht von unten auf), bleibt kurz und geht wieder.
      const walks = g.way === "besuch" && !qr, way = walks ? 112 - home : qr ? 11 : 24, speed = (walks ? 9.5 : 13) * g.pace, there = way / speed;
      const far = g.t < there ? way - g.t * speed : g.t < there + g.stay ? 0 : (g.t - there - g.stay) * speed;
      if (far > way) return null;
      const beat = g.t * 1.75 * g.pace, up = Math.abs(Math.sin(Math.PI * beat)), floor = (qr ? qr.top + 8 : 46.6) + (walks ? 0 : far), x = home + (walks ? far : 0);
      figure(x, floor - up * 2.3, (Math.floor(beat) % 2 ? 1 : -1) * 0.09 * up);
      if (g.label) stamp(g.label, x - (qr ? 0 : Math.max(0, g.label.w / g.label.h * 1.35 - 5.2)), floor - up * 1.2 - tall - 2.4, 2.7, -0.03);
      return { x, y: floor - tall / 2 };
    }
    const speed = (g.way === "ballon" ? 5.4 : 6.2) * g.pace, y = STAGE_H + 22 - g.t * speed - Math.sin(g.t * 0.7 * g.beat + g.lean) * 1.6, sway = Math.sin(g.t * 0.9 * g.beat + g.lean * 3);
    const x = home + sway * 2.2;
    if (g.way === "frei") {
      // Aufkleber und Logos segeln frei nach oben, leicht gedreht und gut lesbar
      const high = g.friend.tall ?? 14;
      stamp(g.picture, x, y - high / 2, high, g.lean * 0.16 + sway * 0.09);
      return y < -2 ? null : { x, y: y - high / 2 };
    }
    if (g.friend.art === "pikachu") {
      // Sitzt in einer gezeichneten Sammelkarte; ihr Rand schließt die Zeichnung links ab.
      const turn = sway * 0.05, h = 21;
      stamp(frameCard, x + 1.9, y - h / 2, h + 1.6, turn);
      figure(x + 0.3, y - 1, turn);
    } else if (g.way === "ballon") {
      const turn = -sway * 0.1, top = y - tall + 0.6;
      const sin = Math.sin(turn), cos = Math.cos(turn), rel = (dx: number, dy: number): Point => [x + cos * dx - sin * dy, y + sin * dx + cos * dy];
      const [bx, by] = rel(4.6, -tall - 6.2);
      stamp(string, ...rel(3.5, (-tall * 1.46 - 3) / 2), (tall * 0.54 + 3) / 0.81, turn + 0.16);
      stamp(pen("ballon", g.ink)[Math.floor(clock * 5) % 3], bx, by, 12.5, turn + 0.05);
      figure(x, y, turn);
      if (g.label) stamp(g.label, ...rel(0, 1.4), 2.7, turn - 0.03);
      return top < -14 ? null : { x, y: y - tall / 2 };
    } else {
      // Surft auf einer fliegenden Karte
      const turn = 0.16 * sway;
      stamp(board, x, y + 0.2, 4.6, turn - 0.06);
      figure(x, y + 0.3, turn * 0.7);
      if (g.label) stamp(g.label, x, y + 3.9, 2.7, turn - 0.03);
    }
    return y < -6 ? null : { x, y: y - tall / 2 };
  }

  function draw(d: number) {
    clock += d;
    if (clock - measured > 0.4 || !layout) { layout = room() ?? layout; measured = clock; resize(); }
    gl!.clear(gl!.COLOR_BUFFER_BIT);
    if (!layout || !body || !hand) return;
    const boil = Math.floor(clock * 5);

    for (const [i, o] of doodles.entries()) {
      o.age += d;
      // Steigt in Schüben, treibt seitlich und dreht sich
      o.y -= o.speed * d * (1 + 0.75 * Math.sin(o.age * 0.8 + o.phase));
      o.turn += o.spin * d * (1 + Math.sin(o.age * 0.5 + o.phase));
      const x = o.x + Math.sin(o.age * 0.45 + o.phase) * o.drift;
      if (o.y < -o.size) { const next = doodle(0); next.y = STAGE_H + next.size + gap(9); doodles[i] = next; continue; }
      stamp(o.scrap ?? pen(o.kind, o.ink)[(boil + i) % 3], x, o.y, o.size, o.turn, o.alpha * mix(o.scrap ? 0.5 : 0.62, 1, smooth((x - 48) / 14)));
    }

    const area = layout, f = area.figure;
    const scale = Math.min(f.w / 1360, f.h / 1540), feet: Point = [f.x + f.w / 2, f.y + f.h];
    let near = 0, side = 0;
    for (let i = guests.length - 1; i >= 0; i--) {
      const guest = guests[i], seen = drawGuest(guest, d, area);
      if (!seen) {
        if (guest.label) gl!.deleteTexture(guest.label.tex);
        guests.splice(i, 1);
        continue;
      }
      const away = seen.x - feet[0];
      const close = smooth((f.w * 1.25 - Math.abs(away)) / 7) * smooth((STAGE_H + 2 - seen.y) / 6) * smooth((seen.y + 6) / 6);
      if (close > near) { near = close; side = Math.max(-1, Math.min(1, away / 12)); }
      if (close > 0.5 && !guest.greeted) { guest.greeted = true; hop = 0; greet(feet, scale); }
    }
    // Höchstens zwei zugleich, und der zweite erst, wenn unten wieder Platz ist
    const crowded = guests.length > 1 || guests.some((g) => g.way === "besuch" || g.way === "guck" || g.t * 5.4 * g.pace < 44);
    if (!waiting && (pause -= d) < 0 && !crowded) void invite();

    // Zwischendurch winkt es auch dem Publikum zu.
    solo -= d;
    if (solo < -3) solo = 6 + gap(8);
    const want = Math.max(near, solo < 0 ? 0.75 : 0);
    joy += (want - joy) * Math.min(1, d * 5);
    look += (side * near - look) * Math.min(1, d * 4);
    arm += (want - arm) * Math.min(1, d * 6);
    hop += d;

    const pose: Pose = { t: Math.floor(clock * 12) / 12, joy, look };
    const jump = hop < 1.3 ? Math.abs(Math.sin(Math.PI * hop / 0.65)) * 1.9 : 0;
    const at: Place = { x: feet[0] - 0.6, y: feet[1] - jump, ax: 715, ay: 1830, scale };
    // Schulter mit dem Körper bewegen
    let sx = ARM_JOINT[0], sy = ARM_JOINT[1];
    AXO.forEach((b, i) => {
      const a = (b.turn?.(pose) ?? 0) * Math.PI / 180, w = shoulder[i];
      sx += w * ((Math.cos(a) - 1) * (ARM_JOINT[0] - b.x) - Math.sin(a) * (ARM_JOINT[1] - b.y));
      sy += w * (Math.sin(a) * (ARM_JOINT[0] - b.x) + (Math.cos(a) - 1) * (ARM_JOINT[1] - b.y) + (b.lift?.(pose) ?? 0));
    });
    const swing = mix(4 + 4 * Math.sin(TAU * pose.t * 0.4), 78 + 15 * Math.sin(TAU * pose.t * 1.7), smooth(arm));
    put(hand, armMesh, { x: 200, y: 1000, unit: 1 / 0.6 }, { x: at.x + (sx - at.ax) * scale, y: at.y + (sy - at.ay) * scale, ax: ARM_JOINT[0], ay: ARM_JOINT[1], scale, turn: swing * Math.PI / 180 });
    put(body, bodyMesh, { x: 30, y: 280, unit: 1 / 0.6 }, at, pose);

    for (let i = sparks.length - 1; i >= 0; i--) {
      const o = sparks[i];
      o.age += d; o.x += o.drift * d; o.y -= o.speed * d; o.turn += o.spin * d;
      if (o.age > 2.4) { sparks.splice(i, 1); continue; }
      if (o.age > 0) stamp(pen(o.kind, o.ink)[boil % 3], o.x, o.y, o.size * smooth(o.age / 0.25), o.turn, 1 - smooth((o.age - 1.7) / 0.7));
    }
  }
  /** Kleiner Gruß aus der winkenden Hand */
  function greet(feet: Point, scale: number) {
    const x = feet[0] + (290 - 715) * scale, y = feet[1] + (880 - 1830) * scale;
    const signs = ["hi", ...["herz", "stern", "note", "blitz", "karte"].sort(() => Math.random() - 0.5).slice(0, 2)];
    signs.forEach((kind, i) => sparks.push({ kind, ink: kind === "hi" ? 6 : kind === "herz" ? 3 : 5, x: x - i * 1.1, y, size: i ? 3 : 4.6, speed: rand(5, 7), drift: -1.4 - i * 1.8,
      phase: 0, turn: rand(-0.3, 0.3), spin: rand(-0.4, 0.4), alpha: 1, age: -0.25 - i * 0.22, burst: true }));
  }
  function resize() {
    const ratio = Math.min(2, window.devicePixelRatio || 1), w = Math.min(2560, Math.round(canvas.clientWidth * ratio)), h = Math.round(w * canvas.clientHeight / Math.max(1, canvas.clientWidth));
    if (!w || !h || canvas.width === w && canvas.height === h) return;
    canvas.width = w; canvas.height = h;
    gl!.viewport(0, 0, w, h);
  }
  gl.uniform2f(at, 2 / 100, -2 / STAGE_H);
  const frameCard = upload(paperCard(), 100, 128), board = upload(flyingCard(), 200, 60), string = upload(sketch("M50 4 C40 30 60 60 50 96", "#ffffff", 0, 1.8), 100, 100);

  function loop(now: number) {
    if (!running) return;
    frame = requestAnimationFrame(loop);
    // 30 Bilder je Sekunde reichen und schonen den Messe-Laptop.
    if (now - last < 30) return;
    const d = Math.min(0.1, (now - last) / 1000);
    last = now;
    draw(d);
  }
  const lost = (event: Event) => { event.preventDefault(); running = false; cancelAnimationFrame(frame); onLost(); };
  canvas.addEventListener("webglcontextlost", lost);
  void (async () => {
    try {
      const [b, a] = await Promise.all([picture("/park/axolotl-koerper.webp"), picture("/park/axolotl-arm.webp"), document.fonts.load('italic 900 40px "Montserrat Variable"')]);
      if (!running) return;
      body = b; hand = a;
      for (const src of SCRAPS) void picture(src).then((p) => scraps.push(p), () => {});
      frame = requestAnimationFrame((now) => { last = now; loop(now + 31); onReady(); });
    } catch { /* Das stehende Bild bleibt sichtbar. */ }
  })();
  return () => {
    running = false;
    cancelAnimationFrame(frame);
    canvas.removeEventListener("webglcontextlost", lost);
    for (const list of pens.values()) for (const p of list) gl.deleteTexture(p.tex);
    for (const p of pictures.values()) void p.then((t) => gl.deleteTexture(t.tex), () => {});
    for (const p of [frameCard, board, string]) gl.deleteTexture(p.tex);
    for (const g of guests) if (g.label) gl.deleteTexture(g.label.tex);
    for (const b of [points, coords, order]) gl.deleteBuffer(b);
    gl.deleteProgram(program);
  };
}

function grid(nx: number, ny: number, bones: Bone[], source: (u: number, v: number) => Point): Mesh {
  const uv = new Float32Array((nx + 1) * (ny + 1) * 2), index = new Uint16Array(nx * ny * 6);
  let n = 0;
  for (let y = 0; y <= ny; y++) for (let x = 0; x <= nx; x++) { uv[n++] = x / nx; uv[n++] = y / ny; }
  n = 0;
  for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++) {
    const a = y * (nx + 1) + x, b = a + nx + 1;
    index.set([a, a + 1, b, a + 1, b + 1, b], n); n += 6;
  }
  const weights = bones.map((b) => Float32Array.from({ length: uv.length / 2 }, (_, i) => b.weight(...source(uv[i * 2], uv[i * 2 + 1]))));
  return { px: uv, uv, index, weights, bones };
}

function link(gl: WebGL2RenderingContext): WebGLProgram {
  const program = gl.createProgram();
  const add = (type: number, code: string) => { const s = gl.createShader(type)!; gl.shaderSource(s, code); gl.compileShader(s); gl.attachShader(program, s); gl.deleteShader(s); };
  add(gl.VERTEX_SHADER, "#version 300 es\nlayout(location=0) in vec2 p;layout(location=1) in vec2 c;uniform vec2 at;out vec2 uv;void main(){uv=c;gl_Position=vec4(p.x*at.x-1.,p.y*at.y+1.,0.,1.);}");
  add(gl.FRAGMENT_SHADER, "#version 300 es\nprecision mediump float;in vec2 uv;uniform sampler2D s;uniform float alpha;out vec4 o;void main(){o=texture(s,uv,-.4)*alpha;}");
  gl.linkProgram(program);
  return program;
}

function surface(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement("canvas");
  canvas.width = w; canvas.height = h;
  return [canvas, canvas.getContext("2d")!];
}

/** Zeichnet einen Pfad wie mit dem Filzstift: leicht zittrig, verschieden dick, jede Fassung etwas anders */
function sketch(d: string, ink: string, version: number, thick = 5): HTMLCanvasElement {
  const [canvas, g] = surface(256, 256);
  g.scale(2.56, 2.56);
  g.translate(6, 6); g.scale(0.88, 0.88);
  g.strokeStyle = g.fillStyle = ink;
  g.lineCap = g.lineJoin = "round";
  for (const part of d.split(/(?=M)/)) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", part);
    const length = path.getTotalLength(), steps = Math.max(2, Math.ceil(length / 2.5)), seed = version * 7.3 + part.length;
    let before: Point | null = null;
    for (let i = 0; i <= steps; i++) {
      const p = path.getPointAtLength(length * i / steps), s = length * i / steps;
      const next: Point = [p.x + Math.sin(s * 0.21 + seed) * 0.9 + Math.sin(s * 0.67 + seed * 2) * 0.45, p.y + Math.cos(s * 0.19 + seed * 1.7) * 0.9 + Math.sin(s * 0.59 + seed) * 0.45];
      if (before) {
        g.lineWidth = thick * (1 + Math.sin(s * 0.13 + seed * 3) * 0.24);
        g.beginPath(); g.moveTo(...before); g.lineTo(...next); g.stroke();
      }
      before = next;
    }
  }
  return canvas;
}

/** Namensschild als türkiser Papierstreifen */
function ribbon(name: string): [HTMLCanvasElement, number, number] {
  const font = 'italic 900 40px "Montserrat Variable",system-ui,sans-serif';
  const [, probe] = surface(1, 1);
  probe.font = font;
  const w = Math.ceil(probe.measureText(name).width) + 56, h = 66;
  const [canvas, g] = surface(w, h);
  g.fillStyle = "#5ce5e9";
  g.beginPath(); g.moveTo(8, 5); g.lineTo(w - 2, 1); g.lineTo(w - 9, h - 6); g.lineTo(1, h - 1); g.fill();
  g.font = font; g.fillStyle = "#050808"; g.textBaseline = "middle"; g.textAlign = "center";
  g.fillText(name, w / 2, h / 2 + 2);
  return [canvas, w, h];
}

function paperCard(): HTMLCanvasElement {
  const [canvas, g] = surface(500, 640);
  g.lineJoin = "round";
  g.fillStyle = "#fffdf8"; g.strokeStyle = "#0b0d10"; g.lineWidth = 13;
  g.beginPath(); g.moveTo(16, 22); g.lineTo(482, 14); g.lineTo(488, 624); g.lineTo(12, 628); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#5ce5e9"; g.lineWidth = 7;
  g.beginPath(); g.moveTo(44, 52); g.lineTo(456, 46); g.lineTo(460, 594); g.lineTo(42, 598); g.closePath(); g.fill(); g.stroke();
  return canvas;
}

function flyingCard(): HTMLCanvasElement {
  const [canvas, g] = surface(600, 180);
  g.lineJoin = "round"; g.lineWidth = 11; g.strokeStyle = "#0b0d10"; g.fillStyle = "#fffdf8";
  g.beginPath(); g.moveTo(110, 24); g.lineTo(560, 14); g.lineTo(480, 158); g.lineTo(26, 166); g.closePath(); g.fill(); g.stroke();
  g.fillStyle = "#f6c430"; g.lineWidth = 6;
  g.beginPath(); g.moveTo(136, 48); g.lineTo(512, 40); g.lineTo(460, 132); g.lineTo(82, 140); g.closePath(); g.fill(); g.stroke();
  return canvas;
}
