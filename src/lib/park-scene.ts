import { DOODLES, PARK_FRIENDS, SCRAPS, loosePick, type Friend } from "./park-friends";

/**
 * Bewegte Szene hinter den Monitortexten. Alle Längen sind Hundertstel der Bühnenbreite (wie cqw).
 * Die Figuren sind die unveränderten Zeichnungen. Sie bewegen sich nur als Ganzes (wiegen, neigen, hüpfen),
 * wie Papierfiguren. Nichts wird verbogen, damit Gesicht und Linien immer dem Original entsprechen.
 */
const STAGE_H = 56.25;
const smooth = (x: number) => { const c = Math.min(1, Math.max(0, x)); return c * c * (3 - 2 * c); };
const mix = (a: number, b: number, t: number) => a + (b - a) * t;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
/** Zufällige Wartezeit: oft kurz, manchmal lang, nie im Takt */
const gap = (average: number) => -Math.log(1 - Math.random() * 0.98) * average;

type Point = [number, number];
type Texture = { tex: WebGLTexture; w: number; h: number };
/** Lage eines Bildes: Bildpunkt (ax, ay) liegt auf (x, y), gedreht und skaliert; `stretch` streckt es leicht in die Höhe */
type Place = { x: number; y: number; ax: number; ay: number; scale: number; turn?: number; alpha?: number; stretch?: number };

const INKS = ["#5ce5e9", "#5ce5e9", "#5ce5e9", "#ff8fb8", "#a98bff", "#f6c430", "#ffffff"];
type Doodle = { kind: string; scrap?: Texture; ink: number; x: number; y: number; size: number; speed: number; drift: number; phase: number; turn: number; spin: number; alpha: number; age: number; burst: boolean };
type Way = "ballon" | "karte" | "besuch" | "guck" | "frei";
type Guest = { friend: Friend; picture: Texture; label?: Texture; way: Way; t: number; greeted: boolean; lean: number; ink: number; aside: number; pace: number; stay: number; beat: number };
/** Wo die Figur und ein freier Streifen daneben liegen */
export type ParkRoom = { figure: { x: number; y: number; w: number; h: number }; lane: number; qr?: { x: number; top: number } };

export type ParkSceneOptions = { canvas: HTMLCanvasElement; room: () => ParkRoom | null; friends?: Friend[]; /** Freigegebene Figuren der Gäste, darf sich laufend ändern */ guestFigures?: () => Friend[]; onReady: () => void; onLost: () => void };

/** Startet die Szene und gibt eine Funktion zum Beenden zurück. Ohne WebGL2 bleibt das stehende Bild. */
export function startParkScene({ canvas, room, friends = PARK_FRIENDS, guestFigures = () => [], onReady, onLost }: ParkSceneOptions): () => void {
  const gl = canvas.getContext("webgl2", { alpha: true, antialias: true, premultipliedAlpha: true });
  if (!gl) return () => {};
  let running = true;
  let frame = 0;
  const pens = new Map<string, Texture[]>();
  const pictures = new Map<string, Promise<Texture>>();

  const program = link(gl);
  const at = gl.getUniformLocation(program, "at"), alphaAt = gl.getUniformLocation(program, "alpha");
  const points = gl.createBuffer(), coords = gl.createBuffer();
  gl.bindVertexArray(gl.createVertexArray());
  gl.bindBuffer(gl.ARRAY_BUFFER, points); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
  gl.bindBuffer(gl.ARRAY_BUFFER, coords); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 0, 0);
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
  /** Figuren der Gäste bekommen denselben weißen Papierrand und werden nach dem Auftritt wieder freigegeben. */
  function guestPicture(src: string): Promise<Texture> {
    const image = new Image();
    image.src = src;
    return image.decode().then(() => { const edged = paperEdge(image); return upload(edged, edged.width, edged.height); });
  }
  function release(guest: Guest) {
    if (guest.label) gl!.deleteTexture(guest.label.tex);
    if (guest.friend.guest) gl!.deleteTexture(guest.picture.tex);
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

  gl.bindBuffer(gl.ARRAY_BUFFER, coords); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([0, 0, 1, 0, 0, 1, 1, 1]), gl.STATIC_DRAW);
  function put(texture: Texture, { x, y, ax, ay, scale, turn = 0, alpha = 1, stretch = 1 }: Place) {
    const sin = Math.sin(turn), cos = Math.cos(turn), out = new Float32Array(8);
    [[0, 0], [texture.w, 0], [0, texture.h], [texture.w, texture.h]].forEach(([px, py], i) => {
      const dx = (px - ax) * scale, dy = (py - ay) * scale * stretch;
      out[i * 2] = x + cos * dx - sin * dy;
      out[i * 2 + 1] = y + sin * dx + cos * dy;
    });
    gl!.bindTexture(gl!.TEXTURE_2D, texture.tex);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, points); gl!.bufferData(gl!.ARRAY_BUFFER, out, gl!.STREAM_DRAW);
    gl!.uniform1f(alphaAt, alpha);
    gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
  }
  const stamp = (texture: Texture, x: number, y: number, height: number, turn = 0, alpha = 1) =>
    put(texture, { x, y, ax: texture.w / 2, ay: texture.h / 2, scale: height / texture.h, turn, alpha });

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
  const nextGuestFigure = loosePick(guestFigures, Math.random, (f) => f.src);
  // Je mehr Gäste mitmachen, desto öfter sind sie dran, höchstens jedes zweite Mal.
  const chooseFriend = () => { const count = guestFigures().length; return count && Math.random() < Math.min(0.5, 0.2 + count * 0.03) ? nextGuestFigure() : nextFriend(); };
  const guests: Guest[] = [];
  let waiting = false, pause = rand(0.8, 3);
  async function invite() {
    if (!friends.length) return;
    waiting = true;
    const friend = chooseFriend();
    try {
      const image = await (friend.guest ? guestPicture(friend.src) : picture(friend.src));
      if (!running) { if (friend.guest) gl!.deleteTexture(image.tex); return; }
      const chance = Math.random();
      const way: Way = friend.art === "aufkleber" ? "frei" : friend.art === "pikachu" ? "ballon" : friend.art === "gengar" ? (chance < 0.5 ? "besuch" : "guck")
        : chance < 0.36 ? "ballon" : chance < 0.68 ? "karte" : chance < 0.86 ? "besuch" : "guck";
      guests.push({ friend, picture: image,
        label: friend.name ? upload(...ribbon(friend.name)) : undefined, way,
        t: 0, greeted: false, lean: rand(-1, 1), ink: Math.floor(rand(0, INKS.length)), aside: friend.art === "aufkleber" ? rand(-0.5, 3) : rand(-3.5, 2.5), pace: rand(0.72, 1.4), stay: rand(1.4, 4.5), beat: rand(0.6, 1.3) });
      pause = 1.2 + gap(4.2);
    } catch { pause = 5; } finally { waiting = false; }
  }
  let look = 0, hop = 9, solo = 6, clock = 0, last = 0, layout: ParkRoom | null = null, measured = -1;
  let body: Texture | null = null;

  function drawGuest(g: Guest, d: number, area: ParkRoom): { x: number; y: number } | null {
    g.t += d;
    const tall = g.friend.art === "gengar" ? 17 : g.friend.guest ? Math.min(19, 15 * g.picture.h / g.picture.w) : 19;
    // x/y ist die Mitte der Füße
    const figure = (x: number, y: number, turn: number) => put(g.picture, { x, y, ax: g.picture.w / 2, ay: g.picture.h, scale: tall / g.picture.h, turn });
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
    if (!layout || !body) return;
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
      const guest = guests[i];
      // Zurückgezogen oder heruntergenommen: verschwindet auch mitten im Auftritt
      const removed = guest.friend.guest && !guestFigures().some((f) => f.src === guest.friend.src);
      const seen = removed ? null : drawGuest(guest, d, area);
      if (!seen) {
        release(guest);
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

    // Zwischendurch grüßt es auch das Publikum.
    if ((solo -= d) < 0 && !near) { solo = 12 + gap(12); hop = 0; greet(feet, scale); }
    look += (side * near - look) * Math.min(1, d * 1.8);
    hop += d;
    // Die Zeichnung bleibt ganz: ruhiges Wiegen und Atmen, neigt sich zum Freund und hüpft zweimal kurz.
    const jump = hop < 1.2 ? Math.abs(Math.sin(Math.PI * hop / 0.6)) * (hop < 0.6 ? 1.5 : 0.8) : 0;
    put(body, { x: feet[0] - 0.6, y: feet[1] - jump, ax: (715 - 30) * 0.6, ay: (1830 - 280) * 0.6, scale: scale / 0.6,
      turn: 0.014 * Math.sin(clock * 0.8) + 0.05 * look, stretch: 1 + 0.006 * Math.sin(clock * 1.7) });

    for (let i = sparks.length - 1; i >= 0; i--) {
      const o = sparks[i];
      o.age += d; o.x += o.drift * d; o.y -= o.speed * d; o.turn += o.spin * d;
      if (o.age > 2.4) { sparks.splice(i, 1); continue; }
      if (o.age > 0) stamp(pen(o.kind, o.ink)[boil % 3], o.x, o.y, o.size * smooth(o.age / 0.25), o.turn, 1 - smooth((o.age - 1.7) / 0.7));
    }
  }
  /** Kleiner gezeichneter Gruß neben dem Kopf */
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
      const [b] = await Promise.all([picture("/park/axolotl.webp"), document.fonts.load('italic 900 40px "Montserrat Variable"')]);
      if (!running) return;
      body = b;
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
    guests.forEach(release);
    for (const b of [points, coords]) gl.deleteBuffer(b);
    gl.deleteProgram(program);
  };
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

/** Weißer Papierrand rund um eine freigestellte Figur */
function paperEdge(image: HTMLImageElement): HTMLCanvasElement {
  const w = image.naturalWidth, h = image.naturalHeight, edge = Math.max(3, Math.round(h * 0.014));
  const [white, p] = surface(w, h);
  p.drawImage(image, 0, 0);
  p.globalCompositeOperation = "source-in"; p.fillStyle = "#fdfbf6"; p.fillRect(0, 0, w, h);
  const [canvas, g] = surface(w + edge * 2, h + edge * 2);
  for (let i = 0; i < 20; i++) g.drawImage(white, edge + Math.cos(i * Math.PI / 10) * edge, edge + Math.sin(i * Math.PI / 10) * edge);
  g.drawImage(image, edge, edge);
  return canvas;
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
