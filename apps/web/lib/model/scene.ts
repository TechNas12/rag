import {
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  CubicBezierCurve3,
  DirectionalLight,
  Euler,
  Float32BufferAttribute,
  Group,
  HemisphereLight,
  InstancedMesh,
  LineBasicMaterial,
  LineSegments,
  MathUtils,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  PCFShadowMap,
  PerspectiveCamera,
  PlaneGeometry,
  PMREMGenerator,
  Quaternion,
  Scene,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  TubeGeometry,
  Vector3,
  WebGLRenderer,
  type Material,
  type MeshStandardMaterialParameters,
  type Object3D,
  type Texture,
} from "three";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import * as cards from "./cards";
import { clamp, nearestStop, SENTENCES, shotAt, smooth, step, wordShown } from "./timeline";

const FLOORS = ["Your documents", "Embedding", "LLM and reasoning", "Your answer"];
const CLOSED = 4.1; // between floors when the tower is whole
const OPEN = { wide: 6, narrow: 8.8 }; // and when the story is inside it, with room for the words
const FOV = 26;
const WIDE = 1024;

export interface Model {
  /** Where the story is, from 0 to END. */
  setMoment(moment: number): void;
  turn(radians: number): void;
  setMoving(moving: boolean): void;
  setVisible(visible: boolean): void;
  resize(): void;
  dispose(): void;
}

interface Options {
  /** Reduced motion: whole moments, with nothing in between. */
  calm: boolean;
  /** Called with the moment on screen, which trails the scroll position a little. */
  onMoment(moment: number): void;
}

/** The same "random" layout every time, so the picture doesn't change between visits. */
function randomiser(seed: number) {
  return () => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
}

function segments(pairs: Vector3[][], color: string, opacity: number) {
  const geometry = new BufferGeometry();
  const numbers = pairs.flat().flatMap((v) => [v.x, v.y, v.z]);
  geometry.setAttribute("position", new Float32BufferAttribute(numbers, 3));
  return new LineSegments(geometry, new LineBasicMaterial({ color, transparent: true, opacity }));
}

/** A sheet printed on both sides, because the tower turns all the way round. */
function printed<M extends Material>(material: M, width: number, height: number, slice = [0, 1]) {
  const [top, bottom] = slice as [number, number];
  const geometry = new PlaneGeometry(width, height * (bottom - top));
  const uv = geometry.attributes.uv!;
  for (let i = 0; i < uv.count; i++) uv.setY(i, uv.getY(i) > 0.5 ? 1 - top : 1 - bottom);
  const mesh = new Mesh(geometry, material);
  mesh.castShadow = material instanceof MeshStandardMaterial;
  const back = new Mesh(geometry, material);
  back.rotation.y = Math.PI;
  mesh.add(back);
  return mesh;
}

function put<T extends Object3D>(parent: Object3D, child: T, x: number, y: number, z: number, turn = 0, lean = 0) {
  child.position.set(x, y, z);
  child.rotation.set(lean, turn, 0, "YXZ");
  parent.add(child);
  return child;
}

/** Hidden parts are skipped altogether, so a scale of 0 never reaches the renderer. */
function size(object: Object3D, scale: number) {
  object.visible = scale > 0.001;
  object.scale.setScalar(Math.max(scale, 0.001));
}

type Word = ReturnType<typeof cards.word>;

/** Breaks words into as few rows as fit, with the rows as even as possible. */
function balance(words: Word[], gap: number, room: number) {
  function wrap(limit: number) {
    const rows: { width: number; words: Word[] }[] = [{ width: 0, words: [] }];
    for (const word of words) {
      let row = rows.at(-1)!;
      if (row.words.length && row.width + word.width > limit) rows.push((row = { width: 0, words: [] }));
      row.words.push(word);
      row.width += word.width + gap;
    }
    return rows;
  }
  const fewest = wrap(room);
  for (let limit = room * 0.4; limit < room; limit += 0.05) {
    const rows = wrap(limit);
    if (rows.length === fewest.length) return rows;
  }
  return fewest;
}

export async function createModel(canvas: HTMLCanvasElement, { calm, onMoment }: Options): Promise<Model> {
  // The words are drawn once, so their typeface has to be ready first.
  await document.fonts.load('500 20px "Instrument Sans Variable"');

  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;
  const scene = new Scene();
  const camera = new PerspectiveCamera(FOV, 1, 0.1, 200);

  // Stone and paper: a room to reflect, and fine bumps for the light to catch on.
  const generator = new PMREMGenerator(renderer);
  const room = generator.fromScene(new RoomEnvironment(), 0.04).texture;
  generator.dispose();
  const bumps = cards.grain();
  const stone = cards.stone();
  const surface = (options: MeshStandardMaterialParameters) =>
    new MeshStandardMaterial({ envMap: room, envMapIntensity: 0.16, bumpMap: bumps, bumpScale: 0.6, ...options });
  const card = (map: Texture, width: number, height: number, lit = true, slice?: number[]) =>
    printed(
      lit ? surface({ map, roughness: 0.8 }) : new MeshBasicMaterial({ map, transparent: true }),
      width,
      height,
      slice,
    );

  scene.add(new HemisphereLight("#f4f6f5", "#1c2022", 0.7));
  const sun = new DirectionalLight("#fffaf2", 2.1);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  Object.assign(sun.shadow.camera, { left: -10, right: 10, top: 12, bottom: -12, near: 1, far: 50 });
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  scene.add(sun, sun.target);

  const floors = FLOORS.map((name, i) => {
    const floor = put(scene, new Group(), 0, 0, 0);
    const slab = new Mesh(
      new RoundedBoxGeometry(6.6, 0.5, 3.8, 4, 0.12),
      surface({ map: stone, roughness: 0.38, metalness: 0.2, envMapIntensity: 0.32, bumpScale: 1.6 }),
    );
    slab.receiveShadow = true;
    put(floor, slab, 0, -0.25, 0);
    const label = cards.floorName(i + 1, name);
    const edge = new MeshBasicMaterial({ map: label, transparent: true });
    put(floor, new Mesh(new PlaneGeometry(6, 0.5), edge), 0, -0.25, 1.906);
    put(floor, new Mesh(new PlaneGeometry(6, 0.5), edge), 0, -0.25, -1.906, Math.PI);
    return floor;
  });
  const [, map, reader, result] = floors as [Group, Group, Group, Group];
  const random = randomiser(11);
  const matrix = new Matrix4();

  // ---------- Floor 1: documents, already cut into the strips they will become.
  const leaseText = ["Either party may end", "with sixty days’ notice"];
  const amendmentText = ["Notice is now", "ninety days"];
  const even = [0, 0.2, 0.4, 0.6, 0.8, 1];
  const marked = [0, 0.19, 0.45, 0.7, 0.85, 1];
  // What each document is about decides which group of points its passages join.
  const papers = [
    { map: cards.page("Lecture 4"), w: 1.3, h: 1.7, at: [-2.35, 0.03, -0.95], turn: 0.12, cuts: even, group: 3 },
    { map: cards.sheet("Bills"), w: 1.3, h: 1.7, at: [-0.5, 0.03, -1.1], turn: -0.06, cuts: even, group: 4 },
    { map: cards.photo("Leaking tap"), w: 1.9, h: 1.45, at: [2.0, 0.03, -1.1], turn: -0.02, cuts: even, group: 2 },
    { map: cards.recording("Call with landlord"), w: 1.7, h: 1, at: [2.2, 0.03, 0.85], turn: -0.16, cuts: even, group: 1 },
    { map: cards.markedPage("Lease 2025", leaseText), w: 1.3, h: 1.7, at: [-1.45, 0.03, 0.75], turn: 0.16, cuts: marked, group: 0 },
    { map: cards.markedPage("Amendment", amendmentText), w: 1.3, h: 1.7, at: [0.45, 0.03, 0.85], turn: -0.1, cuts: marked, group: 0 },
  ];

  // ---------- The opening: these and many more are scattered over the whole screen, circling it.
  const extra = [
    cards.page("Thesis draft"), cards.page("Letter"), cards.sheet("Budget"), cards.page("Meeting notes"),
    cards.markedPage("Contract", ["Payment is due", "within thirty days"]), cards.page("Job offer"),
    cards.sheet("Grades"), cards.page("Insurance"), cards.page("Syllabus"), cards.page("Manual"),
  ];
  const scatter = (i: number) => {
    const far = i < papers.length ? 0.1 + i * 0.06 : random();
    return {
      angle: i * 2.39996 + random() * 0.5, // the golden angle spreads them evenly
      // Small, faraway sheets fill the space near the headline, and big ones pass the edges.
      reach: MathUtils.lerp(0.98, 0.66, far) + random() * 0.42,
      depth: 11 + 21 * far,
      tumble: new Vector3(random() - 0.5, random() - 0.5, (random() - 0.5) * 0.6),
      late: random() * 0.34,
    };
  };
  const poses = papers.map((paper, i) => ({
    ...scatter(i),
    home: new Vector3(...(paper.at as [number, number, number])),
    rest: new Quaternion().setFromEuler(new Euler(i > 3 ? -0.2 : -0.16, paper.turn, 0, "YXZ")),
    tall: paper.h,
    base: new Vector3(),
    facing: new Quaternion(),
  }));
  const more = Array.from({ length: 34 }, (_, i) => {
    const mesh = printed(surface({ map: extra[i % extra.length]!, roughness: 0.8 }), 1.3, 1.7);
    mesh.castShadow = false;
    scene.add(mesh);
    return { mesh, onto: poses[i % poses.length]!, ...scatter(papers.length + i) };
  });

  // ---------- Floor 2: every passage as a point.
  const PER_GROUP = 46;
  const near = () => (random() + random() + random()) / 1.5 - 1;
  const groups: [string, number, number, number][] = [
    ["notice", 0.7, 0.95, 0.65],
    ["rent", -2.15, 1.2, -0.5],
    ["repairs", 2.35, 0.9, -0.6],
    ["lectures", -1.6, 0.5, 1.1],
    ["bills", -0.4, 1.35, -1.2],
  ];
  const question = new Vector3(1.4, 0.55, 1.3);
  const spokenAt = new Vector3(0.3, 2.1, -1.4);
  const gathered: Vector3[] = [];
  const scattered: Vector3[] = [];
  const signs = groups.map(([name, x, y, z], g) => {
    const spots = Array.from(
      { length: PER_GROUP },
      () => new Vector3(x + near() * 0.72, Math.max(0.12, y + near() * 0.45), z + near() * 0.6),
    );
    // The passages that will answer the question come first, so the story can follow them.
    if (g === 0) spots.sort((a, b) => a.distanceTo(question) - b.distanceTo(question));
    gathered.push(...spots);
    for (let i = 0; i < PER_GROUP; i++) {
      scattered.push(new Vector3((random() - 0.5) * 6, 0.12 + random() * 1.75, (random() - 0.5) * 3.2));
    }
    return put(map, sign(name, g === 0, 1.5), x, y + 0.64, z);
  });
  const dots = new InstancedMesh(
    new SphereGeometry(0.042, 12, 8),
    surface({ roughness: 0.28, metalness: 0.1, envMapIntensity: 0.6, bumpMap: null }),
    gathered.length,
  );
  dots.frustumCulled = false;
  const grain = gathered.map(() => random());
  map.add(dots);

  function sign(text: string, strong: boolean, width: number) {
    const look = new SpriteMaterial({ map: cards.tag(text, strong), transparent: true, depthTest: false });
    const sprite = new Sprite(look);
    sprite.scale.set(width, width / 5, 1);
    return sprite;
  }

  const white = () => new MeshBasicMaterial({ color: "#ffffff", transparent: true });
  const asked = put(map, new Mesh(new SphereGeometry(0.1, 20, 16), white()), 0, 0, 0);
  const halo = put(map, new Mesh(new TorusGeometry(0.19, 0.009, 8, 48), white()), question.x, question.y, question.z);
  const askedSign = put(map, sign("your question", true, 1.75), question.x + 0.35, 0.25, question.z + 0.3);
  const closest = gathered.slice(0, 6);
  const rays = segments(closest.map((spot) => [question, spot]), "#ffffff", 0.8);
  map.add(rays);

  // Strips of paper, each with the point it turns into.
  const strips = papers.flatMap((paper, d) =>
    paper.cuts.slice(0, -1).map((top, k) => {
      const bottom = paper.cuts[k + 1]!;
      const mesh = card(paper.map, paper.w, paper.h, true, [top, bottom]);
      scene.add(mesh);
      const inGroup = [0, 1, 2, 3, 4, 5].filter((other) => other < d && papers[other]!.group === paper.group).length;
      let dot = paper.group * PER_GROUP + 3 + inGroup * 5 + k;
      if (d === 5 && k === 2) dot = 0; // the amendment's marked passage
      if (d === 4 && k === 2) dot = 1; // the lease's
      if (d === 4 && k === 4) dot = 2; // the one about the deposit
      return {
        mesh,
        dot,
        d,
        k,
        middle: (1 - (top + bottom) / 2) * paper.h,
        tilt: (random() - 0.5) * 0.22,
        slide: (random() - 0.5) * 0.3,
      };
    }),
  );
  const fromStrip = new Set(strips.map((strip) => strip.dot));

  // ---------- Floor 3: the passages, the language model, and what it works out.
  const slips = [
    { source: "Amendment", text: amendmentText, used: true, y: 0.5, z: 1.1 },
    { source: "Lease 2025", text: leaseText, used: true, y: 1.24, z: 0.25 },
    { source: "Lease 2025", text: ["Deposit returned", "in thirty days"], used: false, y: 1.98, z: -0.6 },
  ].map(({ source, text, used, y, z }) => {
    const mesh = card(cards.passage(source, text, used), 1.9, 0.82);
    scene.add(mesh);
    return {
      mesh,
      home: new Vector3(-2.1, y, z),
      turned: new Quaternion().setFromEuler(new Euler(-0.12, 0.2, 0, "YXZ")),
    };
  });

  const columns = [0, 1, 2, 3].map((column) =>
    Array.from(
      { length: 12 },
      (_, i) => new Vector3(-0.6 + column * 0.42, 0.35 + Math.floor(i / 3) * 0.5, -0.4 + (i % 3) * 0.5),
    ),
  );
  const links: Vector3[][] = [];
  for (let column = 0; column < 3; column++) {
    for (const from of columns[column]!) {
      for (const to of columns[column + 1]!) if (random() < 0.26) links.push([from, to]);
    }
  }
  const net = segments(links, "#9fb09e", 0.4);
  const nodes = new InstancedMesh(
    new SphereGeometry(0.066, 14, 10),
    new MeshBasicMaterial({ transparent: true }),
    48,
  );
  nodes.frustumCulled = false;
  reader.add(net, nodes);

  const thoughts = ["One says 90, one 60", "Amendment is newer", "So it’s 90 days"].map((text, i) => {
    const home = new Vector3(2.1, 1.9 - i * 0.62, -0.3 + i * 0.45);
    const mesh = put(reader, card(cards.thought(text), 2.1, 0.46, false), home.x, home.y, home.z, -0.18, -0.08);
    return { mesh, home };
  });
  const intake = segments(
    [0, 1].flatMap((i) => [1, 4, 7].map((node) => [new Vector3(-1.16, slips[i]!.home.y, slips[i]!.home.z - 0.19), columns[0]![node + i]!])),
    cards.SAGE,
    0.8,
  );
  const outcome = thoughts.map(({ home }, i) =>
    segments([2, 5, 8].map((node) => [columns[3]![node + (i % 2)]!, new Vector3(1.08, home.y, home.z - 0.18)]), cards.SAGE, 0.7),
  );
  reader.add(intake, ...outcome);

  // ---------- Floor 4: the answer, and the sparks it is written with.
  const answer = cards.answer();
  const panel = put(result, card(answer.map, 4.6, 2.5, false), 0, 1.34, 0.6, 0, -0.14);
  const back = new Mesh(
    new RoundedBoxGeometry(4.56, 2.46, 0.08, 3, 0.04),
    surface({ color: "#20221f", roughness: 0.4, envMapIntensity: 0.6 }),
  );
  back.castShadow = true;
  put(panel, back, 0, 0, -0.05);
  panel.children[0]!.position.z = -0.1; // its other side, behind the board
  const sparks = Array.from({ length: 14 }, (_, i) => {
    const mesh = new Mesh(new SphereGeometry(0.05, 12, 8), new MeshBasicMaterial({ color: "#e4f2e1" }));
    scene.add(mesh);
    return { mesh, node: columns[3]![(i * 5) % 12]!, to: new Vector3(-1.9 + (i % 7) * 0.6, 1.75 - Math.floor(i / 7) * 0.3, 0.75) };
  });

  // ---------- Threads from the marked passages to the answer, shown while the tower is whole.
  const at = (floor: number, x: number, y: number, z: number) => new Vector3(x, y - CLOSED * floor, z);
  const on = (floor: number, spot: Vector3) => at(floor, spot.x, spot.y, spot.z);
  const threads = [
    [
      at(0, 0.5, 0.04, 1.1), at(0, 0.6, -0.25, 1.1), at(0, 1.5, -0.4, 1.2), on(1, closest[0]!), on(1, question),
      at(1, 0.1, 0.1, 1.1), at(1, -0.2, -0.25, 1.1), at(1, -2.9, -0.3, 1.1), at(2, -3.2, 2, 1.1), at(2, -3.15, 0.6, 1),
      at(2, -2.1, 0.5, 0.95), on(2, columns[0]![5]!), on(2, columns[3]![5]!), at(2, 1.0, 0.04, 1.1),
      at(2, 0.9, -0.6, 1.1), at(3, 0.8, 2.66, 0.42),
    ],
    [
      at(0, -1.4, 0.04, 0.9), at(0, -1.2, -0.25, 0.9), at(0, 1, -0.4, 0.8), on(1, closest[1]!), on(1, question),
      at(1, -0.2, 0.1, 0.6), at(1, -0.5, -0.25, 0.6), at(1, -3, -0.3, 0.6), at(2, -3.25, 2.2, 0.5),
      at(2, -3.15, 1.35, 0.3), at(2, -2.1, 1.24, 0.08), on(2, columns[0]![8]!), on(2, columns[3]![4]!),
      at(2, 1.3, 0.04, 0.6), at(2, 1.5, -0.6, 0.7), at(3, 1.6, 2.66, 0.42),
    ],
  ].map((points, p) => {
    const path = new CatmullRomCurve3(points, false, "centripetal");
    const look = new MeshBasicMaterial({ color: cards.SAGE, transparent: true });
    const line = new Mesh(new TubeGeometry(path, 360, 0.016, 6), look);
    scene.add(line);
    const pulses = Array.from({ length: 5 }, (_, i) => {
      const mesh = new Mesh(new SphereGeometry(0.062, 14, 10), new MeshBasicMaterial({ color: "#e4f2e1" }));
      scene.add(mesh);
      return { mesh, offset: i / 5 + p * 0.11 };
    });
    return { path, look, line, pulses, length: line.geometry.index!.count };
  });

  // ---------- The sentences, standing on the back edge of each floor like scenery.
  let sentences: { floor: number; words: { mesh: Mesh<PlaneGeometry, MeshBasicMaterial>; y: number }[] }[] = [];
  let setFor = "";
  function setSentences() {
    const narrow = width < WIDE;
    if (setFor === String(narrow)) return;
    setFor = String(narrow);
    for (const { words } of sentences) {
      for (const { mesh } of words) {
        mesh.removeFromParent();
        mesh.geometry.dispose();
        mesh.material.map?.dispose();
        mesh.material.dispose();
      }
    }
    const letters = narrow ? 0.82 : 0.6;
    const room = narrow ? 6.5 : 7.6;
    sentences = SENTENCES.map(({ floor, text }) => {
      const rows = balance(text.split(" ").map((part) => cards.word(part, letters)), letters * 0.26, room);
      const bottom = [2.35, 2.3, 2.55, 3.0][floor]!;
      const words = rows.flatMap((row, r) => {
        let x = -(row.width - letters * 0.26) / 2;
        return row.words.map(({ width: wide, height: tall, map: texture }) => {
          const look = new MeshBasicMaterial({ map: texture, transparent: true, depthWrite: false, opacity: 0 });
          const mesh = new Mesh(new PlaneGeometry(wide + 0.04, tall), look);
          const y = bottom + (rows.length - 1 - r) * letters * 1.16 + tall / 2;
          put(floors[floor]!, mesh, x + wide / 2, y, -1.7);
          x += wide + letters * 0.26;
          return { mesh, y };
        });
      });
      return { floor, words };
    });
  }

  // ---------- Floors out of focus sink into the background. Solid things change colour instead of
  // turning see-through, or everything behind them would show.
  const ground = new Color("#040504");
  const shown = new Map<Material, number>(); // how present the story wants a see-through part to be
  function parts(objects: Object3D[]) {
    const solid: { material: MeshStandardMaterial; full: Color; shine: number }[] = [];
    const clear: { material: Material; full: number }[] = [];
    const add = (object: Object3D) => {
      const material = (object as Mesh).material as Material | undefined;
      if (material instanceof MeshStandardMaterial) {
        solid.push({ material, full: material.color.clone(), shine: material.envMapIntensity });
      }
      else if (material) clear.push({ material, full: material.opacity });
    };
    for (const object of objects) object.traverse(add);
    return { solid, clear };
  }
  const fading = floors.map((floor, i) => ({ floor: i, ...parts([floor]) }));
  // The passages keep their light while they travel, and fade only with the floor they land on.
  const landedSlips = { floor: 2, ...parts(slips.map(({ mesh }) => mesh)) };

  let wanted = 0; // the moment the page is at
  let moment = 0; // the moment on screen, on its way there
  let dragged = 0;
  let turned = 0;
  let spin = 0;
  let swirl = 0; // how far the scattered documents have circled
  let settled: number | null = null; // the whole turn the tower unwinds to when the story starts
  let moving = !calm;
  let visible = true;
  let frame = 0;
  let last = 0;
  let clock = 0;
  let entrance = calm ? 9 : 0; // seconds since the documents started to fly in
  let width = 1;
  let height = 1;

  const heights = [0, 0, 0, 0];
  const tint = new Color();
  const quiet = new Color("#969a92");
  const sage = new Color(cards.SAGE);
  const bright = new Color("#ffffff");
  const dark = new Color("#66756a");
  const spark = new Color("#e4f2e1");
  const spot = new Vector3();
  const goal = new Vector3();
  const lean = new Vector3();
  const turn = new Quaternion();
  const tilt = new Euler();
  const flat = new Quaternion();
  const roll = new Quaternion();
  const forward = new Vector3(0, 0, 1);
  const fall = new CubicBezierCurve3();

  function draw() {
    const m = moment;
    const shot = shotAt(m);
    const finish = step(m, 12.45, 0.65); // everything comes back for the whole tower
    const whole = finish;
    const rise = step(m, 0.35, 0.75); // the first floor comes up to meet the documents
    const gap = MathUtils.lerp(CLOSED, width >= WIDE ? OPEN.wide : OPEN.narrow, 1 - smooth(shot.all));
    floors.forEach((floor, i) => {
      heights[i] = -gap * i - (1 - rise) * 9;
      floor.position.y = heights[i]!;
      floor.visible = rise > 0;
    });

    // ----- camera
    const tan = 2 * Math.tan(MathUtils.degToRad(FOV / 2));
    const wide = width >= WIDE;
    const ratio = width / height;
    // On a narrow screen the tower fits between the two halves of the headline (see .split).
    const letters = MathUtils.clamp(width * 0.13, 40, 96);
    const above = 72 + letters;
    const between = height - above - 204 - letters;
    const share = wide ? 0.86 : MathUtils.clamp((between * 0.94) / height, 0.2, 0.62);
    const towerAway = Math.max(15.6 / (tan * share), 8 / (tan * ratio * 0.96));
    const floorAway = Math.max(5.7 / (tan * 0.94), (wide ? 8.4 : 6.9) / (tan * ratio * 0.96)) + 1.2;
    const away = MathUtils.lerp(floorAway, towerAway, shot.all);
    const floorY = -gap * shot.floor + (wide ? 1.6 : 2.3);
    const lookY = MathUtils.lerp(floorY, -1.5 * CLOSED + 0.6, shot.all);
    // Spins freely while the tower is whole, then unwinds to the nearest full turn.
    if (shot.all > 0.999) settled = null;
    else settled ??= Math.round(spin / (Math.PI * 2)) * Math.PI * 2;
    const loose = settled === null ? spin : MathUtils.lerp(settled, spin, smooth(shot.all));
    const angle = shot.turn + turned + loose + Math.sin(clock * 0.3) * 0.03;
    camera.position.set(
      Math.sin(angle) * Math.cos(shot.lift) * away,
      lookY + Math.sin(shot.lift) * away,
      Math.cos(angle) * Math.cos(shot.lift) * away,
    );
    camera.lookAt(0, lookY, 0);
    camera.aspect = ratio;
    const drop = (wide ? -0.025 : 0.5 - (above + between / 2) / height) * shot.all;
    camera.setViewOffset(width, height, 0, height * drop, width, height);
    // The light turns with the camera, so the side being read is always lit.
    sun.target.position.set(0, lookY, 0);
    sun.position.set(Math.sin(angle - 0.4) * 14, lookY + 14, Math.cos(angle - 0.4) * 14);

    // ----- the documents circle the headline, then fly together onto the first floor
    camera.updateMatrixWorld();
    const halfTan = tan / 2;
    const arriving = smooth(clamp(entrance / 1.6));
    function drift({ angle: around, reach, depth: near, tumble }: ReturnType<typeof scatter>) {
      const depth = near * (width >= WIDE ? 1 : 1.45); // smaller sheets on a small screen
      const direction = around + swirl;
      const out = reach * (1 + (1 - arriving) * 0.3);
      spot.set(
        Math.cos(direction) * out * halfTan * ratio * depth,
        Math.sin(direction) * out * halfTan * depth,
        -depth,
      );
      camera.localToWorld(spot);
      turn.setFromEuler(
        tilt.set(
          Math.sin(clock * 0.5 * (1 + tumble.x) + around) * 0.5,
          Math.sin(clock * 0.4 * (1 + tumble.y) + around * 2) * 0.6,
          tumble.z * 1.6 + Math.sin(clock * 0.3 + around) * 0.15,
        ),
      );
      turn.premultiply(camera.quaternion);
    }
    const gathering = ({ late }: { late: number }) => step(m, 0.2 + late, 0.72);
    for (const pose of poses) {
      const going = gathering(pose);
      goal.copy(pose.home);
      goal.y += heights[0]!;
      if (going < 1) {
        drift(pose);
        pose.facing.slerpQuaternions(turn, pose.rest, going);
        // Its middle drifts, while everything after this works from its bottom edge.
        spot.sub(lean.set(0, pose.tall / 2, 0).applyQuaternion(pose.facing));
        pose.base.lerpVectors(spot, goal, going);
        pose.base.y += Math.sin(Math.PI * going) * 1.2;
      } else {
        pose.facing.copy(pose.rest);
        pose.base.copy(goal);
      }
    }
    more.forEach((sheet, i) => {
      const going = gathering(sheet);
      size(sheet.mesh, going < 1 ? 1 : 0);
      if (going === 1) return;
      drift(sheet);
      const { home, rest, tall } = sheet.onto;
      goal.set(0, tall / 2, -0.03 * (1 + (i % 5))).applyQuaternion(rest).add(home);
      goal.y += heights[0]!;
      sheet.mesh.position.lerpVectors(spot, goal, going);
      sheet.mesh.position.y += Math.sin(Math.PI * going) * 1.2;
      sheet.mesh.quaternion.slerpQuaternions(turn, rest, going);
      // Far sheets are dimmer, which gives the screen depth.
      const level = MathUtils.lerp(clamp(1.05 - (sheet.depth - 11) * 0.036), 1, going);
      sheet.mesh.material.color.setScalar(level);
      sheet.mesh.material.envMapIntensity = 0.16 * level;
    });

    // ----- pages are cut, and the strips fall off the front edge and shrink to points
    for (const strip of strips) {
      const { mesh, d, k, middle } = strip;
      const { base, facing } = poses[d]!;
      const cut = step(m, 2.2 + d * 0.05, 0.5) * (1 - finish);
      const going = finish > 0 ? 0 : step(m, 3.15 + d * 0.05 + (4 - k) * 0.035, 0.7);
      const hop = Math.sin(Math.PI * clamp((m - 1.35 - d * 0.07) / 0.4)) * 0.25;
      spot.set(strip.slide * cut, middle * (1 + cut * 0.32) + hop, 0).applyQuaternion(facing).add(base);
      mesh.quaternion.copy(facing).multiply(roll.setFromAxisAngle(forward, strip.tilt * cut));
      if (going > 0) {
        const to = scattered[strip.dot]!;
        fall.v0.copy(spot);
        fall.v1.set(spot.x, spot.y + 0.5, 3.4);
        fall.v2.set(to.x, heights[1]! + 4.2, 3.4);
        fall.v3.set(to.x, heights[1]! + to.y, to.z);
        fall.getPoint(going, spot);
        mesh.quaternion.slerp(flat, going);
      }
      mesh.position.copy(spot);
      size(mesh, finish > 0 ? finish : going >= 1 ? 0 : 1 - 0.95 * going ** 1.6);
    }

    // ----- points appear, gather by meaning, and the nearest to the question light up
    const gather = (i: number) => Math.max(whole, step(m, 4.75 + grain[i]! * 0.3, 0.6));
    const lit = Math.max(whole, step(m, 6.9, 0.3));
    for (let i = 0; i < gathered.length; i++) {
      const g = Math.floor(i / PER_GROUP);
      const born = fromStrip.has(i) ? step(m, 3.95, 0.12) : step(m, 3.65 + grain[i]! * 0.5, 0.2);
      const chosen = i < 6 ? lit : 0;
      spot.lerpVectors(scattered[i]!, gathered[i]!, gather(i));
      spot.y += Math.sin(clock * 0.8 + i) * 0.012;
      const scale = Math.max(whole, born) * (0.85 + grain[i]! * 0.3) * (1 + chosen * 0.55);
      dots.setMatrixAt(i, matrix.makeScale(scale, scale, scale).setPosition(spot));
      tint.lerpColors(quiet, sage, g === 0 ? gather(i) : 0).lerp(bright, chosen);
      dots.setColorAt(i, tint.multiplyScalar((0.75 + grain[i]! * 0.35) * (i < 6 ? 1 : 1 - 0.35 * lit * (1 - whole))));
    }
    dots.instanceMatrix.needsUpdate = true;
    dots.instanceColor!.needsUpdate = true;
    signs.forEach((item, g) => shown.set(item.material, Math.max(whole, step(m, 5.1 + g * 0.06, 0.25))));
    // The question drops out of the sentence that asks it.
    const landing = Math.max(whole, step(m, 6.2, 0.4));
    asked.position.lerpVectors(spokenAt, question, landing);
    asked.position.y += Math.sin(Math.PI * landing) * 0.5;
    size(asked, Math.max(whole, step(m, 6.1, 0.12)));
    const arrived = Math.max(whole, step(m, 6.55, 0.15));
    shown.set(askedSign.material, arrived);
    shown.set(rays.material, lit);
    const ring = (clock * 0.45) % 1;
    halo.quaternion.copy(camera.quaternion);
    halo.scale.setScalar(1 + ring * 0.8);
    shown.set(halo.material, arrived * (1 - ring));

    // ----- the nearest points fall to the next floor and open up as passages again
    slips.forEach(({ mesh, home, turned: facing }, i) => {
      const going = Math.max(whole, step(m, 7.72 + i * 0.05, 0.72));
      const from = gathered[i]!;
      fall.v0.set(from.x, heights[1]! + from.y, from.z);
      fall.v1.set(from.x, heights[1]! + 1.2, 3.6);
      fall.v2.set(home.x, heights[2]! + home.y + 3, 3.2);
      fall.v3.set(home.x, heights[2]! + home.y, home.z);
      fall.getPoint(going, mesh.position);
      mesh.quaternion.slerpQuaternions(flat, facing, going);
      const opened = step(going, 0, 0.6);
      size(mesh, opened);
    });

    // ----- the model reads, then says what it makes of them one line at a time
    const awake = Math.max(whole, step(m, 8.2, 0.5));
    const busy = Math.max(whole, step(m, 9.2, 0.3));
    shown.set(net.material, awake);
    shown.set(nodes.material, awake);
    shown.set(intake.material, busy * (0.6 + 0.4 * Math.sin(clock * 3)));
    for (let i = 0; i < 48; i++) {
      const wave = Math.max(0, Math.sin(clock * 2.2 + m * 5 - Math.floor(i / 12) * 1.1 + Math.sin(i * 4.7)));
      nodes.setMatrixAt(i, matrix.makeTranslation(columns[Math.floor(i / 12)]![i % 12]!));
      nodes.setColorAt(i, tint.lerpColors(dark, spark, wave * wave * busy));
    }
    nodes.instanceColor!.needsUpdate = true;
    thoughts.forEach(({ mesh, home }, i) => {
      const said = Math.max(whole, step(m, 9.4 + i * 0.28, 0.2));
      mesh.position.x = home.x - (1 - said) * 0.9 + Math.sin(clock * 0.9 - i) * 0.02;
      size(mesh, 0.6 + 0.4 * said);
      mesh.visible = said > 0;
      shown.set(mesh.material, said);
      shown.set(outcome[i]!.material, said);
    });

    // ----- sparks carry the result down, and the answer writes itself
    sparks.forEach(({ mesh, node, to }, i) => {
      const going = step(m, 10.45 + i * 0.025, 0.7);
      fall.v0.set(node.x, heights[2]! + node.y, node.z);
      fall.v1.set(node.x + 0.6, heights[2]! + node.y, 3.4);
      fall.v2.set(to.x, heights[3]! + to.y + 3.5, 3.2);
      fall.v3.set(to.x, heights[3]! + to.y, to.z);
      fall.getPoint(going, mesh.position);
      size(mesh, going > 0 && going < 1 ? Math.min(1, 12 * going, 12 * (1 - going)) : 0);
    });
    answer.show(Math.max(whole, clamp((m - 11.2) / 0.85)));

    // ----- threads tie the answer back to its pages once the tower closes again
    const tied = smooth(clamp(shot.all * 5 - 4));
    const drawn = step(m, 13.0, 0.6);
    for (const { path, look, line, pulses, length } of threads) {
      look.opacity = 0.6 * tied;
      line.visible = tied > 0.01;
      // In the ending they run upwards, from the answer to the page.
      const from = Math.floor(((1 - drawn) * length) / 36) * 36;
      line.geometry.setDrawRange(from, length - from);
      for (const { mesh, offset } of pulses) {
        const along = (clock * 0.03 + offset) % 1;
        path.getPointAt(along, mesh.position);
        size(mesh, along > 1 - drawn ? tied : 0);
      }
    }

    // ----- sentences
    sentences.forEach(({ words }, s) => {
      words.forEach(({ mesh, y }, i) => {
        const here = wordShown(SENTENCES[s]!, i, words.length, m);
        mesh.visible = here > 0;
        mesh.material.opacity = here;
        mesh.position.y = y - (1 - here) * 0.35;
      });
    });

    // ----- focus
    for (const { floor, solid, clear } of m < 8.6 ? fading : [...fading, landedSlips]) {
      const far = clamp(Math.abs(shot.floor - floor) * 1.6 - 0.6);
      const strength = 1 - 0.9 * far * (1 - shot.all);
      for (const { material, full } of clear) {
        material.opacity = full * strength * (shown.get(material) ?? 1);
        material.visible = material.opacity > 0.004;
      }
      for (const { material, full, shine } of solid) {
        material.envMapIntensity = shine * strength ** 1.6;
        material.color.copy(full).multiplyScalar(strength ** 1.6);
        material.emissive.copy(ground).multiplyScalar(1 - strength);
      }
    }

    renderer.render(scene, camera);
    onMoment(m);
  }

  function tick(now: number) {
    frame = 0;
    const seconds = Math.min(0.05, (now - last) / 1000);
    last = now;
    const arriving = entrance < 3;
    if (arriving) entrance += seconds;
    if (moving) {
      clock += seconds;
      // Fast while the documents fly in, then a slow steady turn.
      if (moment < 1.3) swirl += seconds * (0.07 + 1.5 * (1 - smooth(clamp(entrance / 2.4))));
      if (shotAt(moment).all > 0.999) spin += seconds * 0.28;
    }
    const ease = calm ? 1 : 1 - Math.exp(-seconds * 6);
    moment += (wanted - moment) * ease;
    turned += (dragged - turned) * ease;
    if (Math.abs(wanted - moment) < 0.0005) moment = wanted;
    if (Math.abs(dragged - turned) < 0.0005) turned = dragged;
    draw();
    if (moving || arriving || moment !== wanted || turned !== dragged) wake();
  }
  // Draws only while something changes and the model is on screen.
  function wake() {
    if (!frame && visible) frame = requestAnimationFrame(tick);
  }

  function resize() {
    const box = canvas.parentElement!;
    width = box.clientWidth;
    height = box.clientHeight;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    setSentences();
    draw();
  }

  // Draw everything once, unseen, so scrolling never stops to load the next floor.
  await renderer.compileAsync(scene, camera);
  const culled: Object3D[] = [];
  scene.traverse((object) => {
    if (object.frustumCulled) culled.push(object);
    object.frustumCulled = false;
  });
  renderer.render(scene, camera);
  for (const object of culled) object.frustumCulled = true;

  resize();
  wake();

  return {
    setMoment(next) {
      wanted = calm ? nearestStop(next) : next;
      wake();
    },
    turn(radians) {
      // Inside the story the words must stay readable, so a drag can only lean the view.
      if (moment < 0.5) swirl += radians * 0.5;
      else if (shotAt(moment).all > 0.999) spin += radians;
      else dragged = MathUtils.clamp(dragged + radians, -0.5, 0.5);
      wake();
    },
    setMoving(next) {
      moving = next;
      wake();
    },
    setVisible(next) {
      visible = next;
      wake();
    },
    resize,
    dispose() {
      visible = false;
      cancelAnimationFrame(frame);
      scene.traverse((object) => {
        const { geometry, material } = object as Mesh<BufferGeometry, MeshBasicMaterial>;
        geometry?.dispose();
        material?.map?.dispose();
        material?.dispose();
      });
      for (const map of [room, stone, bumps]) map.dispose();
      renderer.dispose();
    },
  };
}
