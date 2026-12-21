/**
 * The landing page hero: a small 3D high street at opening time.
 * Staff walk to a café; a clock-in only counts once they are inside its boundary ring.
 * One of them tries from the bus stop first and is refused, then walks in late.
 * Light theme = morning shift, dark theme = the same street at night.
 *
 * Plain three.js (no React renderer) and loaded lazily, so the app bundle stays small.
 */
import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { cn } from "@/lib/utils";

interface FeedEvent {
  id: number;
  who: string;
  colour: string;
  time: string;
  ok: boolean;
  note: string;
}

const LOOP_SECONDS = 25;
const STORY_START = 7 * 60 + 50; // 07:50, one story minute per second
const SHIFT_START = 8 * 60;
const GRACE_MINUTES = 5;
const FENCE_CENTRE = new THREE.Vector3(0.2, 0, -0.9);
const FENCE_RADIUS = 2.9;

const fmt = (mins: number) => `${String(Math.floor(mins / 60)).padStart(2, "0")}:${String(Math.floor(mins % 60)).padStart(2, "0")}`;

type Pair = [string, string];
const C = {
  ground: ["#E4E8F2", "#28305F"] as Pair,
  tileSide: ["#C9CFE2", "#1B2149"] as Pair,
  pavement: ["#D4DAE8", "#232B58"] as Pair,
  road: ["#8B94AD", "#141938"] as Pair,
  lane: ["#F7F8FC", "#7C84BD"] as Pair,
  grass: ["#A9D49B", "#2C4E47"] as Pair,
  tree: ["#5FB07A", "#2D5F52"] as Pair,
  trunk: ["#8A6A4F", "#4A3A3A"] as Pair,
  warehouse: ["#9DADC9", "#3A4878"] as Pair,
  warehouseDoor: ["#6F7FA0", "#273259"] as Pair,
  cafe: ["#F6F2EC", "#C9C3D8"] as Pair,
  cafeRoof: ["#3B3778", "#262257"] as Pair,
  bakery: ["#E8B6A5", "#8C5F69"] as Pair,
  bakeryRoof: ["#7C4A57", "#4A2C3A"] as Pair,
  house: ["#B9D4CA", "#4E6B70"] as Pair,
  houseRoof: ["#45606A", "#2A3B48"] as Pair,
  door: ["#2A2580", "#2A2580"] as Pair,
  glass: ["#BFD2FF", "#FFD58A"] as Pair,
  glassGlow: ["#000000", "#FFB547"] as Pair,
  lampHead: ["#E7EBF5", "#FFE2A8"] as Pair,
  lampGlow: ["#000000", "#FFC76B"] as Pair,
  metal: ["#59607A", "#3A4066"] as Pair,
  fence: ["#10B981", "#3DDC97"] as Pair,
  cloud: ["#FFFFFF", "#3A4478"] as Pair,
};

/** A material whose colours follow the day/night mix. */
interface Themed {
  mat: THREE.MeshStandardMaterial | THREE.MeshBasicMaterial;
  colour: Pair;
  emissive?: Pair;
  emissiveIntensity?: [number, number];
}

function canvasTexture(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d")!;
  draw(g);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Round badge drawn on a canvas: a tick for a clock-in that counted, a cross for one that didn't. */
function badgeTexture(ok: boolean) {
  return canvasTexture(128, 128, (g) => {
    g.fillStyle = ok ? "#10B981" : "#E5484D";
    g.beginPath();
    g.arc(64, 64, 56, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = "#FFFFFF";
    g.lineWidth = 14;
    g.lineCap = "round";
    g.lineJoin = "round";
    g.beginPath();
    if (ok) {
      g.moveTo(38, 66);
      g.lineTo(56, 84);
      g.lineTo(90, 46);
    } else {
      g.moveTo(44, 44);
      g.lineTo(84, 84);
      g.moveTo(84, 44);
      g.lineTo(44, 84);
    }
    g.stroke();
  });
}

function stripesTexture(a: string, b: string, stripes: number, vertical = true) {
  return canvasTexture(256, 256, (g) => {
    const step = 256 / stripes;
    for (let i = 0; i < stripes; i++) {
      g.fillStyle = i % 2 === 0 ? a : b;
      if (vertical) g.fillRect(i * step, 0, step, 256);
      else g.fillRect(0, i * step, 256, step);
    }
  });
}

function signTexture(text: string) {
  return canvasTexture(512, 128, (g) => {
    g.fillStyle = "#2A2580";
    g.fillRect(0, 0, 512, 128);
    g.fillStyle = "#FFFFFF";
    g.font = '800 84px "Big Shoulders Display", "Arial Narrow", Arial, sans-serif';
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(text, 256, 70);
  });
}

function softShadowTexture() {
  return canvasTexture(256, 256, (g) => {
    const grad = g.createRadialGradient(128, 128, 10, 128, 128, 128);
    grad.addColorStop(0, "rgba(20,22,60,0.45)");
    grad.addColorStop(1, "rgba(20,22,60,0)");
    g.fillStyle = grad;
    g.fillRect(0, 0, 256, 256);
  });
}

/** A polyline the walkers follow, measured so we can place someone by distance travelled. */
class Route {
  private lengths: number[] = [];
  readonly total: number;
  constructor(readonly points: THREE.Vector3[]) {
    let sum = 0;
    for (let i = 1; i < points.length; i++) {
      sum += points[i].distanceTo(points[i - 1]);
      this.lengths.push(sum);
    }
    this.total = sum;
  }
  at(u: number, out: THREE.Vector3, heading?: { value: number }) {
    const d = Math.min(Math.max(u, 0), 1) * this.total;
    let i = 0;
    while (i < this.lengths.length - 1 && this.lengths[i] < d) i++;
    const start = i === 0 ? 0 : this.lengths[i - 1];
    const a = this.points[i];
    const b = this.points[i + 1];
    const seg = this.lengths[i] - start || 1;
    out.lerpVectors(a, b, (d - start) / seg);
    if (heading) heading.value = Math.atan2(b.x - a.x, b.z - a.z);
    return out;
  }
}

interface Leg {
  route: Route;
  from: number;
  to: number;
}

interface WalkerDef {
  name: string;
  top: string;
  skin: string;
  hair: string;
  longHair?: boolean;
  appear: number;
  legs: Leg[];
  /** Tries to clock in from outside the boundary at this time (seconds into the loop). */
  refusedAt?: number;
}

const v = (x: number, z: number) => new THREE.Vector3(x, 0, z);

function walkerScript(): WalkerDef[] {
  return [
    { name: "Amara", top: "#4F46E5", skin: "#7A4B2E", hair: "#1E1410", appear: 0.2, legs: [{ route: new Route([v(6.4, 1.5), v(0.2, 1.5), v(0.2, -0.7)]), from: 0.4, to: 7.2 }] },
    { name: "Kwame", top: "#D97706", skin: "#5A3622", hair: "#120C09", appear: 1.2, legs: [{ route: new Route([v(-6.4, 5.0), v(0.25, 5.0), v(0.25, 1.6), v(0.3, -0.7)]), from: 1.4, to: 11.0 }] },
    {
      name: "Ben",
      top: "#10A37F",
      skin: "#F1C9A8",
      hair: "#6B4226",
      appear: 2.8,
      refusedAt: 10.2,
      legs: [
        { route: new Route([v(-6.5, 6.3), v(-3.7, 5.15)]), from: 3.0, to: 6.0 },
        { route: new Route([v(-3.7, 5.15), v(0.0, 5.15), v(0.0, 1.8), v(0.1, -0.7)]), from: 12.0, to: 20.0 },
      ],
    },
    { name: "Priya", top: "#D9467A", skin: "#B9784F", hair: "#141012", longHair: true, appear: 7.3, legs: [{ route: new Route([v(6.4, 1.2), v(0.4, 1.2), v(0.35, -0.7)]), from: 7.5, to: 14.5 }] },
  ];
}

/** What the feed shows for people who prefer reduced motion (no animation runs). */
const STATIC_FEED: FeedEvent[] = [
  { id: 3, who: "Ben", colour: "#10A37F", time: "08:00", ok: false, note: "At the bus stop, not on site yet" },
  { id: 2, who: "Kwame", colour: "#D97706", time: "07:58", ok: true, note: "On time" },
  { id: 1, who: "Amara", colour: "#4F46E5", time: "07:55", ok: true, note: "On time" },
];
const STATIC_T = 9.4;

const isDark = () => document.documentElement.classList.contains("dark");

export default function TownScene({ className }: { className?: string }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const [feed, setFeed] = useState<FeedEvent[]>([]);
  const [clock, setClock] = useState(fmt(STORY_START));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: "low-power" });
    } catch {
      setFailed(true);
      setFeed(STATIC_FEED);
      return;
    }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    const canvas = renderer.domElement;
    canvas.className = "absolute inset-0 h-full w-full";
    canvas.setAttribute("aria-hidden", "true");
    host.prepend(canvas);

    const scene = new THREE.Scene();
    const pmrem = new THREE.PMREMGenerator(renderer);
    const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environment = envTex;

    const camera = new THREE.OrthographicCamera(-10, 10, 10, -10, 0.1, 100);
    camera.position.set(14, 13.5, 16);
    camera.lookAt(0, 0.4, 0);

    const world = new THREE.Group();
    scene.add(world);

    // Day/night aware materials
    const themed: Themed[] = [];
    const textures: THREE.Texture[] = [];
    const mat = (
      colour: Pair,
      opts: { emissive?: Pair; emissiveIntensity?: [number, number]; roughness?: number; flat?: boolean; map?: THREE.Texture } = {},
    ) => {
      const m = new THREE.MeshStandardMaterial({
        color: colour[0],
        roughness: opts.roughness ?? 0.82,
        metalness: 0,
        flatShading: opts.flat ?? false,
        map: opts.map ?? null,
      });
      if (opts.map) textures.push(opts.map);
      themed.push({ mat: m, colour, emissive: opts.emissive, emissiveIntensity: opts.emissiveIntensity });
      return m;
    };

    // Lights
    const hemi = new THREE.HemisphereLight("#EEF2FF", "#C4CCB0", 1.1);
    scene.add(hemi);
    const sun = new THREE.DirectionalLight("#FFF1D6", 2.6);
    sun.position.set(-7, 14, 9);
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    const sc = sun.shadow.camera;
    sc.left = -10;
    sc.right = 10;
    sc.top = 10;
    sc.bottom = -10;
    sc.near = 1;
    sc.far = 40;
    sun.shadow.bias = -0.0005;
    sun.shadow.normalBias = 0.02;
    sun.shadow.radius = 3;
    scene.add(sun);

    // Soft contact shadow so the street floats above the page
    const shadowTex = softShadowTexture();
    textures.push(shadowTex);
    const contact = new THREE.Mesh(
      new THREE.PlaneGeometry(22, 22),
      new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }),
    );
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = -1.05;
    world.add(contact);

    // Base tile and ground
    const tile = new THREE.Mesh(new RoundedBoxGeometry(14, 0.9, 14, 4, 0.32), mat(C.tileSide));
    tile.position.y = -0.46;
    tile.receiveShadow = true;
    world.add(tile);

    const patch = (w: number, d: number, x: number, z: number, colour: Pair, y = 0.004) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat(colour, { roughness: 0.95 }));
      m.rotation.x = -Math.PI / 2;
      m.position.set(x, y, z);
      m.receiveShadow = true;
      world.add(m);
      return m;
    };
    patch(13.4, 13.4, 0, 0, C.ground, 0.001);
    patch(13.4, 1.8, 0, 1.5, C.pavement); // pavement in front of the shops
    patch(13.4, 2.0, 0, 3.4, C.road); // the high street
    patch(13.4, 1.4, 0, 5.1, C.pavement); // far pavement with the bus stop
    patch(13.4, 0.85, 0, 6.25, C.grass);
    patch(13.4, 2.2, 0, -5.6, C.grass);
    for (let x = -6.2; x <= 6.2; x += 1.25) {
      if (Math.abs(x - 0.1) < 1.1) continue;
      patch(0.62, 0.09, x, 3.4, C.lane, 0.008);
    }
    for (const z of [2.62, 3.01, 3.4, 3.79, 4.18]) patch(1.35, 0.2, 0.1, z, C.lane, 0.009); // zebra crossing

    // Buildings
    const solid = (w: number, h: number, d: number, x: number, z: number, m: THREE.Material, y = h / 2) => {
      const mesh = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 2, 0.05), m);
      mesh.position.set(x, y, z);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      world.add(mesh);
      return mesh;
    };
    const face = (w: number, h: number, x: number, y: number, z: number, m: THREE.Material) => {
      const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      mesh.position.set(x, y, z);
      world.add(mesh);
      return mesh;
    };
    const glass = mat(C.glass, { emissive: C.glassGlow, emissiveIntensity: [0, 1.4], roughness: 0.25 });
    const pitchedRoof = (w: number, d: number, x: number, y: number, z: number, colour: Pair) => {
      const side = w / Math.SQRT2;
      const roof = solid(side, side, d, x, z, mat(colour), y);
      roof.rotation.z = Math.PI / 4;
      return roof;
    };

    // Warehouse with a roller door
    solid(3.8, 2.0, 3.2, -4.4, -3.4, mat(C.warehouse));
    face(1.9, 1.35, -4.4, 0.68, -1.79, mat(C.warehouseDoor, { map: stripesTexture("#FFFFFF", "#D9DEEA", 16, false) }));
    face(0.7, 0.5, -3.0, 1.45, -1.79, glass);

    // The café: the site with the boundary
    solid(3.2, 2.3, 2.8, 0.2, -2.3, mat(C.cafe));
    solid(3.45, 0.22, 3.05, 0.2, -2.3, mat(C.cafeRoof), 2.4);
    face(0.8, 1.35, 0.2, 0.68, -0.885, mat(C.door, { roughness: 0.5 }));
    face(0.95, 0.85, -0.85, 1.0, -0.885, glass);
    face(0.95, 0.85, 1.25, 1.0, -0.885, glass);
    const awning = new THREE.Mesh(
      new RoundedBoxGeometry(3.1, 0.07, 0.9, 2, 0.02),
      mat(["#FFFFFF", "#B9B6D6"], { map: stripesTexture("#2A2580", "#F4F6FB", 12) }),
    );
    awning.position.set(0.2, 1.72, -0.5);
    awning.rotation.x = 0.36;
    awning.castShadow = true;
    world.add(awning);
    const signTex = signTexture("Café");
    textures.push(signTex);
    face(1.5, 0.38, 0.2, 2.08, -0.88, new THREE.MeshBasicMaterial({ map: signTex }));

    // Bakery and a small salon next door
    solid(2.4, 2.8, 2.6, 3.4, -2.4, mat(C.bakery));
    pitchedRoof(2.45, 2.7, 3.4, 2.8, -2.4, C.bakeryRoof);
    face(1.6, 0.8, 3.4, 0.85, -1.095, glass);
    face(0.55, 0.6, 2.85, 2.1, -1.095, glass);
    face(0.55, 0.6, 3.95, 2.1, -1.095, glass);
    solid(1.9, 2.2, 2.3, 5.6, -2.6, mat(C.house));
    pitchedRoof(1.95, 2.4, 5.6, 2.2, -2.6, C.houseRoof);
    face(0.9, 0.7, 5.6, 1.0, -1.445, glass);

    // Trees
    const tree = (x: number, z: number, s = 1) => {
      const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.08 * s, 0.11 * s, 0.7 * s, 6), mat(C.trunk));
      trunk.position.set(x, 0.35 * s, z);
      trunk.castShadow = true;
      world.add(trunk);
      const crown = new THREE.Mesh(new THREE.IcosahedronGeometry(0.62 * s, 0), mat(C.tree, { flat: true }));
      crown.position.set(x, 1.05 * s, z);
      crown.rotation.set(0.3 * s, 0.7 * x, 0);
      crown.castShadow = true;
      crown.receiveShadow = true;
      world.add(crown);
    };
    tree(-6.0, 1.15);
    tree(6.1, 1.0, 0.9);
    tree(-5.7, 6.2, 0.8);
    tree(5.9, 6.25, 0.85);
    tree(-1.6, -5.7, 1.1);
    tree(2.2, -5.8, 1.0);
    tree(-5.9, -5.6, 0.9);

    // Street lamps (they light up at night)
    const lampLights: THREE.PointLight[] = [];
    const lampHead = mat(C.lampHead, { emissive: C.lampGlow, emissiveIntensity: [0, 2.2], roughness: 0.4 });
    const lampPost = mat(C.metal, { roughness: 0.5 });
    for (const [x, z] of [[-2.4, 2.3], [2.9, 2.3], [-5.0, 4.55]] as const) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 1.7, 8), lampPost);
      post.position.set(x, 0.85, z);
      post.castShadow = true;
      world.add(post);
      const head = new THREE.Mesh(new THREE.SphereGeometry(0.13, 12, 8), lampHead);
      head.position.set(x, 1.75, z);
      world.add(head);
      const light = new THREE.PointLight("#FFC76B", 0, 4.5, 2);
      light.position.set(x, 1.65, z);
      world.add(light);
      lampLights.push(light);
    }

    // Bus stop on the far pavement, well outside the café's boundary
    const shelterMetal = mat(C.metal, { roughness: 0.45 });
    solid(1.55, 0.06, 0.6, -3.7, 5.45, shelterMetal, 1.28);
    for (const x of [-4.42, -2.98]) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 1.28, 6), shelterMetal);
      post.position.set(x, 0.64, 5.68);
      world.add(post);
    }
    const panel = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 1.0),
      new THREE.MeshStandardMaterial({ color: "#BFD2FF", transparent: true, opacity: 0.35, roughness: 0.1, side: THREE.DoubleSide }),
    );
    panel.position.set(-3.7, 0.65, 5.7);
    world.add(panel);
    const busSign = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 20), mat(["#E5484D", "#C8414A"]));
    busSign.position.set(-2.75, 1.32, 4.78);
    busSign.rotation.x = Math.PI / 2;
    world.add(busSign);
    const busPole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 6), shelterMetal);
    busPole.position.set(-2.75, 0.65, 4.78);
    world.add(busPole);

    // Clouds drifting over the street
    const cloudMat = mat(C.cloud, { flat: true, roughness: 1 });
    const clouds: THREE.Group[] = [];
    for (const [x, y, z, s] of [[-7, 4.6, -2, 1], [3, 5.2, -4, 0.8], [8, 4.2, 2, 0.7]] as const) {
      const cloud = new THREE.Group();
      for (const [cx, cy, r] of [[0, 0, 0.62], [0.65, -0.08, 0.48], [-0.62, -0.1, 0.45], [0.2, 0.3, 0.42]] as const) {
        const puff = new THREE.Mesh(new THREE.IcosahedronGeometry(r * s, 1), cloudMat);
        puff.position.set(cx * s, cy * s, 0);
        cloud.add(puff);
      }
      cloud.position.set(x, y, z);
      world.add(cloud);
      clouds.push(cloud);
    }

    // The boundary around the café: dashed ring, faint floor and a glowing wall
    const fence = new THREE.Group();
    fence.position.copy(FENCE_CENTRE);
    world.add(fence);
    const dashMat = new THREE.MeshBasicMaterial({ color: C.fence[0], transparent: true, opacity: 0.95, depthWrite: false });
    themed.push({ mat: dashMat, colour: C.fence });
    const DASHES = 36;
    for (let i = 0; i < DASHES; i++) {
      const start = (i / DASHES) * Math.PI * 2;
      const dash = new THREE.Mesh(new THREE.RingGeometry(FENCE_RADIUS - 0.05, FENCE_RADIUS + 0.05, 6, 1, start, ((Math.PI * 2) / DASHES) * 0.55), dashMat);
      dash.rotation.x = -Math.PI / 2;
      dash.position.y = 0.02;
      fence.add(dash);
    }
    const floorMat = new THREE.MeshBasicMaterial({ color: C.fence[0], transparent: true, opacity: 0.08, depthWrite: false });
    themed.push({ mat: floorMat, colour: C.fence });
    const floor = new THREE.Mesh(new THREE.CircleGeometry(FENCE_RADIUS, 64), floorMat);
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = 0.014;
    fence.add(floor);
    const wallMat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uColour: { value: new THREE.Color(C.fence[0]) }, uOpacity: { value: 0.18 } },
      vertexShader: "varying float vY; void main() { vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
      fragmentShader:
        "uniform vec3 uColour; uniform float uOpacity; varying float vY; void main() { gl_FragColor = vec4(uColour, uOpacity * pow(1.0 - vY, 1.7)); \n#include <colorspace_fragment>\n }",
    });
    const wall = new THREE.Mesh(new THREE.CylinderGeometry(FENCE_RADIUS, FENCE_RADIUS, 1.3, 72, 1, true), wallMat);
    wall.position.y = 0.65;
    fence.add(wall);

    // A red pulse under the bus stop when a clock-in from there is refused
    const refuseMat = new THREE.MeshBasicMaterial({ color: "#E5484D", transparent: true, opacity: 0, depthWrite: false });
    const refuseRing = new THREE.Mesh(new THREE.RingGeometry(0.35, 0.47, 40), refuseMat);
    refuseRing.rotation.x = -Math.PI / 2;
    refuseRing.position.set(-3.7, 0.03, 5.15);
    world.add(refuseRing);

    // Staff
    const bodyGeo = new THREE.CapsuleGeometry(0.19, 0.34, 4, 10);
    const headGeo = new THREE.SphereGeometry(0.16, 16, 12);
    const hairGeo = new THREE.SphereGeometry(0.168, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
    const longHairGeo = new THREE.BoxGeometry(0.27, 0.3, 0.08);
    const walkers = walkerScript().map((def) => {
      const group = new THREE.Group();
      const mats: THREE.MeshStandardMaterial[] = [];
      const m = (colour: string) => {
        const mm = new THREE.MeshStandardMaterial({ color: colour, roughness: 0.7, transparent: true, opacity: 0 });
        mats.push(mm);
        return mm;
      };
      const body = new THREE.Mesh(bodyGeo, m(def.top));
      body.position.y = 0.4;
      body.castShadow = true;
      group.add(body);
      const head = new THREE.Mesh(headGeo, m(def.skin));
      head.position.y = 0.94;
      head.castShadow = true;
      group.add(head);
      const hair = new THREE.Mesh(hairGeo, m(def.hair));
      hair.position.y = 0.955;
      hair.rotation.x = -0.28;
      group.add(hair);
      if (def.longHair) {
        const back = new THREE.Mesh(longHairGeo, m(def.hair));
        back.position.set(0, 0.8, -0.12);
        group.add(back);
      }
      group.visible = false;
      world.add(group);
      return { def, group, mats, clockedIn: false, refused: false, yaw: 0 };
    });

    // Badges that pop above someone when they clock in (tick) or are refused (cross)
    const okTex = badgeTexture(true);
    const noTex = badgeTexture(false);
    textures.push(okTex, noTex);
    let badges: { sprite: THREE.Sprite; born: number }[] = [];
    const clearBadges = () => {
      for (const b of badges) {
        world.remove(b.sprite);
        b.sprite.material.dispose();
      }
      badges = [];
    };

    let t = reduceMotion ? STATIC_T : 0;
    let eventId = 0;
    let pulse = 0;
    let refusePulse = 0;
    const emit = (ok: boolean, who: string, colour: string, story: number, note: string, at: THREE.Vector3) => {
      const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: ok ? okTex : noTex, transparent: true, depthTest: false }));
      sprite.position.set(at.x, 1.4, at.z);
      sprite.scale.setScalar(0.01);
      sprite.renderOrder = 10;
      world.add(sprite);
      badges.push({ sprite, born: t });
      if (ok) pulse = 1;
      else refusePulse = 1;
      const event: FeedEvent = { id: ++eventId, who, colour, time: fmt(story), ok, note };
      setFeed((f) => [event, ...f].slice(0, 3));
    };

    const pos = new THREE.Vector3();
    const heading = { value: 0 };
    const updateWalkers = (time: number, story: number, animate: boolean) => {
      for (const w of walkers) {
        const { def } = w;
        const lastLeg = def.legs[def.legs.length - 1];
        const fadeOutAt = lastLeg.to + 0.15;
        let opacity = time >= def.appear ? Math.min(1, (time - def.appear) / 0.4) : 0;
        if (time > fadeOutAt) opacity = Math.max(0, 1 - (time - fadeOutAt) / 0.6);
        w.group.visible = opacity > 0.01;
        if (!w.group.visible) continue;
        for (const mm of w.mats) mm.opacity = opacity;

        const leg = def.legs.find((l) => time >= l.from && time <= l.to);
        let targetYaw: number;
        if (leg) {
          leg.route.at((time - leg.from) / (leg.to - leg.from), pos, heading);
          targetYaw = heading.value;
        } else {
          const done = [...def.legs].reverse().find((l) => time > l.to);
          (done ?? def.legs[0]).route.at(done ? 1 : 0, pos, heading);
          // Waiting between walks (at the bus stop): face the street
          targetYaw = done && done !== lastLeg ? Math.PI : heading.value;
        }
        // Turn the short way round
        const turn = Math.atan2(Math.sin(targetYaw - w.yaw), Math.cos(targetYaw - w.yaw));
        w.yaw = animate ? w.yaw + turn * 0.18 : targetYaw;
        w.group.rotation.y = w.yaw;
        w.group.position.set(pos.x, leg && animate ? Math.abs(Math.sin(time * 9)) * 0.05 : 0, pos.z);

        if (!w.clockedIn && leg && pos.distanceTo(FENCE_CENTRE) < FENCE_RADIUS) {
          w.clockedIn = true;
          const late = Math.floor(story) - SHIFT_START;
          if (animate) emit(true, def.name, def.top, story, late > GRACE_MINUTES ? `${late} minutes late` : "On time", pos);
        }
        if (def.refusedAt !== undefined && !w.refused && time >= def.refusedAt) {
          w.refused = true;
          if (animate) emit(false, def.name, def.top, story, "At the bus stop, not on site yet", pos);
        }
      }
    };

    // Day (light theme) to night (dark theme)
    const a = new THREE.Color();
    const b = new THREE.Color();
    const applyMix = (k: number) => {
      for (const item of themed) {
        item.mat.color.lerpColors(a.set(item.colour[0]), b.set(item.colour[1]), k);
        if (item.emissive && item.mat instanceof THREE.MeshStandardMaterial) {
          item.mat.emissive.lerpColors(a.set(item.emissive[0]), b.set(item.emissive[1]), k);
          const [e0, e1] = item.emissiveIntensity ?? [0, 1];
          item.mat.emissiveIntensity = e0 + (e1 - e0) * k;
        }
      }
      wallMat.uniforms.uColour.value.lerpColors(a.set(C.fence[0]), b.set(C.fence[1]), k);
      hemi.color.lerpColors(a.set("#EEF2FF"), b.set("#5A64B8"), k);
      hemi.groundColor.lerpColors(a.set("#C4CCB0"), b.set("#121838"), k);
      hemi.intensity = 1.1 - 0.6 * k;
      sun.color.lerpColors(a.set("#FFF1D6"), b.set("#A9B8FF"), k);
      sun.intensity = 2.6 - 2.05 * k;
      scene.environmentIntensity = 0.5 - 0.35 * k;
      for (const light of lampLights) light.intensity = 6 * k;
    };
    let mix = isDark() ? 1 : 0;
    let mixTarget = mix;
    applyMix(mix);

    // Fit the street to the canvas. On wide screens it sits to the right of the headline.
    const frame = () => {
      const w = host.clientWidth;
      const h = host.clientHeight;
      if (!w || !h) return;
      renderer.setSize(w, h, false);
      const aspect = w / h;
      const wide = window.innerWidth >= 1024;
      // Small screens zoom in and let the tile's far corners run off the edge
      const viewH = wide ? Math.max(17, 31 / aspect) : Math.max(13.5, 17.5 / aspect);
      const viewW = viewH * aspect;
      const cx = wide ? 0.665 : 0.5;
      const cy = wide ? 0.5 : 0.56;
      camera.left = -viewW * cx;
      camera.right = viewW * (1 - cx);
      camera.top = viewH * cy;
      camera.bottom = -viewH * (1 - cy);
      camera.updateProjectionMatrix();
    };
    frame();

    // Gentle parallax with the pointer
    let px = 0;
    let py = 0;
    let tx = 0;
    let ty = 0;
    const onPointer = (e: PointerEvent) => {
      tx = (e.clientX / window.innerWidth - 0.5) * 2;
      ty = (e.clientY / window.innerHeight - 0.5) * 2;
    };

    const storyAt = (time: number) => STORY_START + time;
    let shownMinute = -1;
    const renderAt = (time: number, animate: boolean, dt: number) => {
      const story = storyAt(time);
      const minute = Math.floor(story);
      if (minute !== shownMinute) {
        shownMinute = minute;
        setClock(fmt(story));
      }
      updateWalkers(time, story, animate);

      for (const badge of badges) {
        const age = time - badge.born;
        const grow = Math.min(1, age / 0.25);
        badge.sprite.scale.setScalar(0.55 * (1 - Math.pow(1 - grow, 3)));
        badge.sprite.position.y = 1.4 + age * 0.22;
        badge.sprite.material.opacity = age > 1.9 ? Math.max(0, 1 - (age - 1.9) / 0.6) : 1;
      }
      const expired = badges.filter((x) => time - x.born > 2.6);
      if (expired.length) {
        for (const x of expired) {
          world.remove(x.sprite);
          x.sprite.material.dispose();
        }
        badges = badges.filter((x) => !expired.includes(x));
      }

      pulse = Math.max(0, pulse - dt * 0.9);
      refusePulse = Math.max(0, refusePulse - dt * 0.7);
      wallMat.uniforms.uOpacity.value = 0.14 + 0.12 * mix + pulse * 0.45;
      dashMat.opacity = 0.75 + pulse * 0.25;
      fence.scale.setScalar(1 + pulse * 0.025);
      refuseMat.opacity = refusePulse * 0.9;
      refuseRing.scale.setScalar(1 + (1 - refusePulse) * 0.8);

      for (const [i, cloud] of clouds.entries()) {
        if (animate) cloud.position.x += dt * (0.18 + i * 0.05);
        if (cloud.position.x > 10) cloud.position.x = -10;
      }

      if (animate) {
        px += (tx - px) * 0.04;
        py += (ty - py) * 0.04;
      }
      world.rotation.y = px * 0.1;
      world.rotation.x = py * 0.025;
      renderer.render(scene, camera);
    };

    const resetLoop = () => {
      clearBadges();
      for (const w of walkers) {
        w.clockedIn = false;
        w.refused = false;
      }
      setFeed([]);
    };

    let raf = 0;
    let last = performance.now();
    let inView = true;
    let pageVisible = !document.hidden;
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!inView || !pageVisible) return;
      if (mix !== mixTarget) {
        mix = mixTarget > mix ? Math.min(mixTarget, mix + dt / 0.6) : Math.max(mixTarget, mix - dt / 0.6);
        applyMix(mix);
      }
      t += dt;
      if (t >= LOOP_SECONDS) {
        t -= LOOP_SECONDS;
        resetLoop();
      }
      renderAt(t, true, dt);
    };

    const renderStatic = () => {
      mix = mixTarget;
      applyMix(mix);
      // Run the script up to the static moment without animation, so everyone is in place
      for (const w of walkers) {
        w.clockedIn = false;
        w.refused = false;
      }
      renderAt(STATIC_T, false, 0);
    };

    if (reduceMotion) {
      setFeed(STATIC_FEED);
      renderStatic();
    } else {
      window.addEventListener("pointermove", onPointer, { passive: true });
      raf = requestAnimationFrame(tick);
    }

    const themeObserver = new MutationObserver(() => {
      mixTarget = isDark() ? 1 : 0;
      if (reduceMotion) renderStatic();
    });
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ["class"] });

    const resizeObserver = new ResizeObserver(() => {
      frame();
      if (reduceMotion) renderStatic();
    });
    resizeObserver.observe(host);

    const viewObserver = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
    });
    viewObserver.observe(host);
    const onVisibility = () => {
      pageVisible = !document.hidden;
      last = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener("pointermove", onPointer);
      document.removeEventListener("visibilitychange", onVisibility);
      themeObserver.disconnect();
      resizeObserver.disconnect();
      viewObserver.disconnect();
      clearBadges();
      scene.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(material)) material.forEach((mm) => mm.dispose());
        else material?.dispose();
      });
      textures.forEach((tex) => tex.dispose());
      envTex.dispose();
      pmrem.dispose();
      renderer.dispose();
      canvas.remove();
    };
  }, []);

  return (
    <div
      ref={hostRef}
      className={cn("relative overflow-hidden", className)}
      role="img"
      aria-label="Illustration of a high street at opening time. Staff walk to a café, and a clock-in only counts once they are inside the café's boundary ring. One person tries from the bus stop first and is refused, then clocks in late from inside."
    >
      {failed && <div className="absolute inset-0 rounded-3xl bg-gradient-to-b from-primary/10 to-transparent" />}

      <div aria-hidden="true" className="pointer-events-none absolute right-4 top-4 text-right sm:right-6 sm:top-6 lg:right-10 lg:top-8">
        <p className="font-brand text-4xl font-extrabold leading-none tabular-nums text-foreground sm:text-6xl">{clock}</p>
        <p className="mt-1 text-xs text-muted-foreground sm:text-sm">Shift starts at 08:00</p>
      </div>

      <ul
        aria-hidden="true"
        className="pointer-events-none absolute bottom-3 left-3 right-3 flex flex-col gap-2 sm:left-auto sm:right-6 sm:w-80 lg:bottom-10 lg:right-10 [&>li:nth-child(n+2)]:hidden lg:[&>li:nth-child(n+2)]:flex"
      >
        {feed.map((event) => (
          <li
            key={event.id}
            className="flex animate-fade-in items-center gap-3 rounded-2xl border border-border/70 bg-card/85 px-3 py-2.5 shadow-sm backdrop-blur-md"
          >
            <span
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full font-brand text-base font-extrabold text-white"
              style={{ backgroundColor: event.colour }}
            >
              {event.who[0]}
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-sm font-semibold leading-tight text-foreground">
                {event.who} {event.ok ? "clocked in" : "tried to clock in"}
              </span>
              <span className={cn("block text-xs leading-tight", event.ok ? "text-muted-foreground" : "text-destructive")}>{event.note}</span>
            </span>
            <span className="font-brand text-lg font-bold tabular-nums text-foreground">{event.time}</span>
            <span
              className={cn(
                "flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white",
                event.ok ? "bg-[#10B981]" : "bg-destructive",
              )}
            >
              {event.ok ? "✓" : "✕"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
