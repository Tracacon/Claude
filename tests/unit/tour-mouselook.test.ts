import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { describe, expect, it } from "vitest";

type Listener = (event: Record<string, unknown>) => void;

class FakeNode {
  id = "";
  hidden = false;
  style: Record<string, string> = {};
  open = false;
  textContent = "";
  title = "";
  tabIndex = 0;
  clientWidth = 960;
  clientHeight = 540;
  dataset: Record<string, string> = {};
  attrs: Record<string, string> = {};
  classes = new Set<string>();
  listeners = new Map<string, Listener[]>();
  children: FakeNode[] = [];
  requestPointerLock?: () => Promise<void> | void;

  constructor(id = "") {
    this.id = id;
  }

  get firstElementChild() {
    return this.children[0] ?? null;
  }
  get lastElementChild() {
    return this.children[this.children.length - 1] ?? this;
  }
  classList = {
    toggle: (name: string, force?: boolean) => {
      const next = force ?? !this.classes.has(name);
      if (next) this.classes.add(name);
      else this.classes.delete(name);
      return next;
    },
  };
  addEventListener(type: string, fn: Listener) {
    const list = this.listeners.get(type) ?? [];
    list.push(fn);
    this.listeners.set(type, list);
  }
  dispatch(type: string, event: Record<string, unknown> = {}) {
    const payload = {
      type,
      target: this,
      preventDefault() {},
      ...event,
    };
    for (const fn of this.listeners.get(type) ?? []) fn(payload);
  }
  setAttribute(name: string, value: string) {
    this.attrs[name] = value;
  }
  getAttribute(name: string) {
    return this.attrs[name] ?? null;
  }
  querySelectorAll() {
    return [];
  }
  closest() {
    return null;
  }
  focus() {}
  click() {
    this.dispatch("click");
  }
  showModal() {
    this.open = true;
  }
  close() {
    this.open = false;
    this.dispatch("close");
  }
  append(...items: FakeNode[]) {
    this.children.push(...items);
  }
  replaceChildren(...items: FakeNode[]) {
    this.children = [...items];
  }
  setPointerCapture() {}
  getClientRects() {
    return [{}];
  }
  getBoundingClientRect() {
    return { left: 0, top: 0, width: this.clientWidth, height: this.clientHeight };
  }
}

function bootSpiel({ finePointer = true, withPointerLock = true } = {}) {
  const ids = [
    "panel",
    "panel-kicker",
    "panel-body",
    "panel-close",
    "scene",
    "walk-view",
    "walk-gl",
    "walk-input",
    "walk-crosshair",
    "walk-hint",
    "turn-hint",
    "mouselook-button",
    "camera-mode",
    "fast-button",
    "zoom-button",
    "map-button",
    "menu-button",
    "challenge-button",
    "challenge-count",
    "challenge-launch",
    "sound-toggle",
    "toolbar",
    "title-screen",
    "play-screen",
    "editor-open",
    "explore",
    "interact",
    "guide",
    "toast",
    "location",
    "game-status",
    "movement-pad",
  ];
  const nodes = Object.fromEntries(ids.map((id) => [id, new FakeNode(id)]));
  nodes["mouselook-button"].hidden = true;
  nodes["walk-crosshair"].hidden = true;
  nodes["play-screen"].hidden = true;

  let lockRequests = 0;
  let lockExits = 0;
  let now = 1000;
  let lastRenderState: { look: { yaw: number; pitch: number } } | null = null;
  let lastPick: { x: number; y: number } | null = null;
  let nextFrame: ((t: number) => void) | null = null;

  const docListeners = new Map<string, Listener[]>();
  const winListeners = new Map<string, Listener[]>();
  const emit = (map: Map<string, Listener[]>, type: string, event: Record<string, unknown> = {}) => {
    const payload = { type, preventDefault() {}, ...event };
    for (const fn of map.get(type) ?? []) fn(payload);
  };

  const doc: Record<string, unknown> = {
    hidden: false,
    pointerLockElement: null as FakeNode | null,
    activeElement: null,
    body: new FakeNode("body"),
    querySelectorAll: () => Object.values(nodes),
    createElement: (tag: string) => new FakeNode(tag),
    addEventListener: (type: string, fn: Listener) => {
      const list = docListeners.get(type) ?? [];
      list.push(fn);
      docListeners.set(type, list);
    },
    exitPointerLock: () => {
      lockExits++;
      doc.pointerLockElement = null;
      emit(docListeners, "pointerlockchange");
    },
  };

  if (withPointerLock) {
    nodes["walk-input"].requestPointerLock = () => {
      lockRequests++;
      doc.pointerLockElement = nodes["walk-input"];
      emit(docListeners, "pointerlockchange");
      return Promise.resolve();
    };
  }

  const win: Record<string, unknown> = {
    HTMLElement: FakeNode,
    document: doc,
    location: { search: "" },
    URLSearchParams,
    performance: { now: () => now },
    matchMedia: (query: string) => ({ matches: query.includes("fine") ? finePointer : false }),
    localStorage: { getItem: () => null, setItem() {} },
    sessionStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    requestAnimationFrame: (fn: (t: number) => void) => {
      nextFrame = fn;
      return 1;
    },
    setTimeout,
    clearTimeout,
    setInterval: () => 0,
    clearInterval: () => {},
    addEventListener: (type: string, fn: Listener) => {
      const list = winListeners.get(type) ?? [];
      list.push(fn);
      winListeners.set(type, list);
    },
    DasK: {
      stations: [],
      spawn: { x: 10, z: 10 },
      extent: { x: 30, z: 20 },
      metresPerUnit: 1,
      stage: { angle: 0 },
      distance: (a: { x: number; z: number }, b: { x: number; z: number }) => Math.hypot(a.x - b.x, a.z - b.z),
      regionAt: () => ({ name: "Foyer", tone: "foyer" }),
      surfaceHeight: () => 0,
      restrictedAt: () => false,
      canStand: () => true,
      clearLine: () => true,
      route: () => [],
      movePoint: (p: { x: number; z: number }, dx: number, dz: number) => ({ x: p.x + dx, z: p.z + dz }),
      dealerNavigation: { canStand: () => true, clearLine: () => true, route: () => [], movePoint: (p: { x: number; z: number }) => p },
    },
    PaperStage: {
      make: () => ({ render() {}, pick: () => ({}) }),
      project: () => [0, 0],
      unproject: (dx: number, dy: number) => ({ x: dx, z: dy }),
      drawMap: () => ({ center: { x: 15, z: 10, zoom: 1 }, scale: 1, pick: () => null }),
    },
    DasKRundgang: {
      make: () => ({
        isAvailable: () => true,
        render: (state: { look: { yaw: number; pitch: number } }) => {
          lastRenderState = state;
        },
        pick: (x: number, y: number) => {
          lastPick = { x, y };
          return {};
        },
      }),
    },
    Staende: {
      challengeEnabled: () => false,
      ready: Promise.resolve(),
      stations: [],
      challenge: () => [],
      challengeStand: () => false,
      actors: () => [],
      version: () => 1,
    },
    ZusammenProbe: {
      stand: () => null,
      join() {},
      stop() {},
      tick: () => [],
      visitors: () => [],
      mapVersion: () => 1,
      avatar: () => null,
      picture: () => null,
    },
    TourBuilder: { icon: () => new FakeNode("svg") },
    LokalMusik: {
      setAllowed() {},
      controls: () => new FakeNode("music"),
    },
    DasKEditor: { open() {} },
  };
  win.window = win;
  win.globalThis = win;

  runInNewContext(readFileSync("public/rundgang-das-k/spiel.v20.js", "utf8"), win);

  return {
    win,
    doc,
    nodes,
    emitDoc: (type: string, event?: Record<string, unknown>) => emit(docListeners, type, event),
    emitWin: (type: string, event?: Record<string, unknown>) => emit(winListeners, type, event),
    startGame: () => nodes.explore.click(),
    renderFrame: () => {
      if (nextFrame) nextFrame(now);
    },
    advanceMs: (ms: number) => {
      now += ms;
    },
    get lockRequests() {
      return lockRequests;
    },
    get lockExits() {
      return lockExits;
    },
    get lastRenderState() {
      return lastRenderState;
    },
    get lastPick() {
      return lastPick;
    },
  };
}

describe("3D-Rundgang Ego-Shooter Maus-Blick (Desktop Pointer Lock)", () => {
  it("rechnet Mausbewegungen mit korrekten Ego-Shooter-Achsen, Spike-Schutz und Pitch-Grenzen um", () => {
    const env = bootSpiel();
    const helper = env.win.DasKMouseLook as {
      applyDelta(look: { yaw: number; pitch: number }, dx: number, dy: number): { yaw: number; pitch: number };
      maxStep: number;
    };

    const start = { yaw: 0, pitch: 0 };
    // Maus nach rechts -> Kamera dreht nach rechts (+yaw)
    expect(helper.applyDelta(start, 50, 0).yaw).toBeGreaterThan(0);
    // Maus nach links -> Kamera dreht nach links (-yaw)
    expect(helper.applyDelta(start, -50, 0).yaw).toBeLessThan(0);
    // Maus nach oben (movementY < 0) -> Kamera blickt nach oben (+pitch)
    expect(helper.applyDelta(start, 0, -50).pitch).toBeGreaterThan(0);
    // Maus nach unten (movementY > 0) -> Kamera blickt nach unten (-pitch)
    expect(helper.applyDelta(start, 0, 50).pitch).toBeLessThan(0);

    // Spike-Clamp verhindert sprunghaftes Wegdrehen beim Aktivieren von Pointer Lock
    const spiked = helper.applyDelta(start, 1000, -1000);
    const clamped = helper.applyDelta(start, helper.maxStep, -helper.maxStep);
    expect(spiked.yaw).toBeCloseTo(clamped.yaw, 8);
    expect(spiked.pitch).toBeCloseTo(clamped.pitch, 8);

    // Vertikaler Blickwinkel bleibt sauber in [-0.82, 0.98] begrenzt
    let look = { yaw: 0, pitch: 0 };
    for (let i = 0; i < 20; i++) look = helper.applyDelta(look, 0, -120);
    expect(look.pitch).toBeCloseTo(0.98, 6);
    for (let i = 0; i < 40; i++) look = helper.applyDelta(look, 0, 120);
    expect(look.pitch).toBeCloseTo(-0.82, 6);
  });

  it("zeigt Maus-Blick nur am Desktop, aktiviert Pointer Lock per Button oder Doppelklick und steuert Blick + Fadenkreuz", () => {
    const env = bootSpiel({ finePointer: true, withPointerLock: true });
    env.startGame();

    expect(env.nodes["mouselook-button"].hidden).toBe(false);
    expect(env.nodes["walk-crosshair"].hidden).toBe(true);

    // Doppelklick auf 3D-Szene aktiviert Maus-Blick
    env.nodes["walk-input"].dispatch("dblclick");
    expect(env.lockRequests).toBe(1);
    expect(env.nodes["play-screen"].dataset.mouselook).toBe("on");
    expect(env.nodes["walk-crosshair"].hidden).toBe(false);
    expect(env.nodes["mouselook-button"].getAttribute("aria-pressed")).toBe("true");

    // Freie Mausbewegung dreht die Kamera im 3D-Rundgang
    env.emitDoc("mousemove", { movementX: 80, movementY: -40 });
    env.renderFrame();
    expect(env.lastRenderState?.look.yaw).toBeGreaterThan(0.15);
    expect(env.lastRenderState?.look.pitch).toBeGreaterThan(0);

    // Linksklick im Maus-Blick zielt über die Bildmitte (Fadenkreuz)
    env.nodes["walk-input"].dispatch("pointerdown", { button: 0, pointerId: 1 });
    expect(env.lastPick).toEqual({ x: 480, y: 270 });

    // Karte öffnen (M) gibt den Mauszeiger automatisch wieder frei
    env.emitWin("keydown", { key: "m", repeat: false });
    expect(env.lockExits).toBe(1);
    expect(env.nodes.panel.open).toBe(true);
    expect(env.nodes["play-screen"].dataset.mouselook).toBe("off");
    expect(env.nodes["walk-crosshair"].hidden).toBe(true);
  });

  it("öffnet beim Beenden mit Esc nicht sofort das Menü, sondern erst beim nächsten Esc", () => {
    const env = bootSpiel({ finePointer: true, withPointerLock: true });
    env.startGame();
    env.nodes["mouselook-button"].click();
    expect(env.nodes["play-screen"].dataset.mouselook).toBe("on");

    // Browser verlässt Pointer Lock auf Esc und feuert evtl. direkt danach keydown Escape
    (env.doc.exitPointerLock as () => void)();
    env.advanceMs(40);
    env.emitWin("keydown", { key: "Escape", repeat: false });
    expect(env.nodes.panel.open).toBe(false);

    // Ein weiteres Esc nach dem Freigeben öffnet das Menü wie gewohnt
    env.advanceMs(300);
    env.emitWin("keydown", { key: "Escape", repeat: false });
    expect(env.nodes.panel.open).toBe(true);
  });

  it("bleibt auf Touch-Geräten ausgeblendet und rundgang.v20.js lässt freien Blick nach unten zu", () => {
    const touchEnv = bootSpiel({ finePointer: false, withPointerLock: true });
    touchEnv.startGame();
    expect(touchEnv.nodes["mouselook-button"].hidden).toBe(true);

    const html = readFileSync("public/rundgang-das-k/index.html", "utf8");
    expect(html).toContain('id="mouselook-button"');
    expect(html).toContain('id="walk-crosshair"');

    const rendererSrc = readFileSync("public/rundgang-das-k/rundgang.v20.js", "utf8");
    expect(rendererSrc).not.toContain("Math.max(-.42,state.look.pitch");
    expect(rendererSrc).toContain("Math.max(-.85,Math.min(1.02");
  });
});
