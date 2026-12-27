import type { CutAngles, StandardView, ViewPayload } from "@millimake/protocol";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";

const THEMES = { light: { axis: 0xb9c0c8, grid: 0xd9dde2, edge: 0x33414f, mesh: 0x1c2733 }, dark: { axis: 0x5a6068, grid: 0x33383e, edge: 0x10151a, mesh: 0xdfe6ee } };
/** 面数多时轮廓线既慢又乱，只画零件 */
const EDGE_LIMIT = 60_000;
/** 相机相对模型的方向。全应用统一：宽沿 X、深沿 Y、高沿 Z，正面朝 -Y，与工程图和切片软件一致；正上和正下略微倾斜，避免与上方向重合 */
const DIRECTIONS: Record<StandardView, [number, number, number]> = {
  iso: [-0.72, -0.9, 0.55], front: [0, -1, 0], back: [0, 1, 0], left: [-1, 0, 0], right: [1, 0, 0], top: [0, -0.001, 1], bottom: [0, -0.001, -1],
};

export interface Display {
  readonly webgl: boolean;
  setModel(glb: Uint8Array): Promise<void>;
  resetView(view?: StandardView): void;
  setView(view: ViewPayload): void;
  /** 默认视角、透明背景的 PNG，用作缩略图 */
  snapshot(width: number, height: number): Promise<Uint8Array>;
  bench(seconds: number, triangles?: number): Promise<number>;
  /** 正对屏幕的一侧，用作剖切方向 */
  facing(): CutAngles;
}

/** 只负责显示。坐标为 mm、Z 轴向上；没有变化时不渲染。 */
export class Viewer implements Display {
  readonly webgl = true;
  private readonly renderer: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(32, 1, 1, 5000);
  private readonly controls: OrbitControls;
  private readonly model = new THREE.Group();
  private readonly surface = new THREE.MeshStandardMaterial({ color: 0x8fa3b8, roughness: 0.62, metalness: 0.05 });
  private readonly line = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 });
  /** 剖切时显示零件内壁，形成蓝色切面 */
  private readonly inner = new THREE.MeshBasicMaterial({ color: new THREE.Color(0x0a59f7), side: THREE.BackSide, toneMapped: false });
  /** 全部三角形的边，切到网格或线框显示时才生成 */
  private readonly mesh = new THREE.LineBasicMaterial({ transparent: true, opacity: 0.8 });
  private direction = DIRECTIONS.iso;
  private readonly cut = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
  /** 切面与外形框的交线，标出切在哪里 */
  private readonly outline = new THREE.LineLoop(new THREE.BufferGeometry(), new THREE.LineBasicMaterial({ color: 0x0a59f7, transparent: true, opacity: 0.7 }));
  /** 操作面板选中的零件 */
  private readonly marker = new THREE.Box3Helper(new THREE.Box3(), new THREE.Color(0x0a59f7));
  private readonly overlay = document.querySelector<SVGSVGElement>("#overlay")!;
  private view: ViewPayload = { theme: "light", tool: "none", section: 0.5, style: "solid", insets: { top: 0, right: 0, bottom: 0, left: 0 }, labels: { w: "{n}", d: "{n}", h: "{n}" }, locale: "en" };
  private box = new THREE.Box3();
  /** 金属材质靠反射显色，没有环境贴图会发黑 */
  private readonly environment: THREE.Texture;
  private bed: THREE.GridHelper | null = null;
  private pending = 0;
  /** 用户转动或缩放过视角；之后画布大小变化时不再自动适配 */
  private turned = false;

  /** environment：预先生成的反射贴图。微信 iOS 上现场生成的是全黑，只能传入 */
  constructor(private readonly canvas: HTMLCanvasElement, environment?: THREE.Texture) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
    const sun = new THREE.DirectionalLight(0xffffff, 2.2);
    sun.position.set(-80, -120, 180);
    this.camera.up.set(0, 0, 1);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0xaab2bd, 2.1), sun, this.model);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.minDistance = 5;
    this.controls.maxDistance = 3000;
    this.controls.addEventListener("start", () => { this.turned = true; });
    this.controls.addEventListener("change", () => this.invalidate());
    canvas.addEventListener("dblclick", () => this.resetView());
    canvas.addEventListener("webglcontextrestored", () => this.invalidate());
    new ResizeObserver(() => this.resize()).observe(canvas);
    this.renderer.localClippingEnabled = true;
    this.environment = environment ?? this.makeEnvironment();
    this.inner.visible = false;
    this.outline.visible = false;
    this.marker.visible = false;
    this.scene.add(this.outline, this.marker);
    this.setTheme("light");
    this.resize();
    this.resetView();
  }

  private makeEnvironment(): THREE.Texture {
    const pmrem = new THREE.PMREMGenerator(this.renderer), texture = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    pmrem.dispose();
    return texture;
  }

  async setModel(glb: Uint8Array): Promise<void> {
    const gltf = await new GLTFLoader().parseAsync(glb.slice().buffer, "");
    const root = new THREE.Group();
    // 引擎导出为米、Y 轴向上，这里还原为 mm、Z 轴向上
    root.scale.setScalar(1000);
    root.rotation.x = Math.PI / 2;
    const meshes: THREE.Mesh[] = [];
    gltf.scene.traverse((o) => { if (o instanceof THREE.Mesh) meshes.push(o); });
    for (const m of meshes) {
      if (!(m.material as THREE.Material).name) m.material = this.surface;
      else (m.material as THREE.MeshStandardMaterial).envMap = this.environment;
      m.add(new THREE.Mesh(m.geometry, this.inner));
      if ((m.geometry.index?.count ?? 0) / 3 < EDGE_LIMIT) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 25), this.line));
    }
    root.add(gltf.scene);
    this.replace(root);
  }

  resetView(view?: StandardView): void {
    this.direction = DIRECTIONS[view ?? "iso"];
    const { clientWidth: w, clientHeight: h } = this.canvas, i = this.view.insets;
    this.turned = false;
    this.controls.target.copy(this.frame(Math.max(w - i.left - i.right, 1), Math.max(h - i.top - i.bottom, 1), 1.12, h || 1));
    this.controls.update();
    this.invalidate();
  }

  /** 画布大小或边距变化后，按当前标准视角重新适配 */
  private refit(): void {
    this.resetView((Object.keys(DIRECTIONS) as StandardView[]).find((k) => DIRECTIONS[k] === this.direction));
  }

  /** 从当前标准视角看，让模型的外接球装进 w×h 的区域；fullHeight 为画布总高。返回模型中心 */
  private frame(w: number, h: number, margin: number, fullHeight: number = h): THREE.Vector3 {
    const box = this.box.isEmpty() ? new THREE.Box3(new THREE.Vector3(-40, -40, 0), new THREE.Vector3(40, 40, 60)) : this.box;
    const center = box.getCenter(new THREE.Vector3()), radius = box.getSize(new THREE.Vector3()).length() / 2;
    const half = Math.atan((Math.tan((this.camera.fov * Math.PI) / 360) * Math.min(w, h)) / fullHeight);
    const dist = (radius / Math.sin(half)) * margin;
    this.camera.near = Math.max(dist / 100, 0.1);
    this.camera.far = dist * 20;
    this.camera.position.copy(center).add(new THREE.Vector3(...this.direction).setLength(dist));
    this.camera.lookAt(center);
    this.camera.updateProjectionMatrix();
    return center;
  }

  setView(view: ViewPayload): void {
    const moved = JSON.stringify(view.insets) !== JSON.stringify(this.view.insets), themed = view.theme !== this.view.theme;
    this.view = view;
    if (themed) this.setTheme(view.theme);
    if (moved) { this.applyInsets(); this.refit(); }
    this.applyStyle();
    this.applySection();
    this.applyMarker();
    this.invalidate();
  }

  async snapshot(width: number, height: number): Promise<Uint8Array> {
    const { position, quaternion, near, far, aspect } = this.camera, saved = { p: position.clone(), q: quaternion.clone(), near, far, aspect };
    const size = this.renderer.getSize(new THREE.Vector2()), ratio = this.renderer.getPixelRatio(), cutting = this.view.tool === "section";
    this.bed!.visible = false;
    const direction = this.direction;
    this.direction = DIRECTIONS.iso;
    if (cutting) this.clip([]);
    this.outline.visible = false;
    this.marker.visible = false;
    const view = this.view;
    this.view = { ...view, style: "solid" }; // 缩略图总是实体
    this.applyStyle();
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(width, height, false);
    this.camera.clearViewOffset();
    this.camera.aspect = width / height;
    this.frame(width, height, 1.05);
    this.renderer.render(this.scene, this.camera);
    // toBlob 在调用时就取走画面，之后可以立即还原，屏幕上不会闪
    const blob = new Promise<Blob>((done, fail) => this.canvas.toBlob((b) => (b ? done(b) : fail(new Error("snapshot failed"))), "image/png"));
    this.bed!.visible = true;
    this.direction = direction;
    this.view = view;
    this.applyStyle();
    this.renderer.setPixelRatio(ratio);
    this.renderer.setSize(size.x, size.y, false);
    position.copy(saved.p); quaternion.copy(saved.q);
    Object.assign(this.camera, { near: saved.near, far: saved.far, aspect: saved.aspect });
    this.applyInsets();
    this.applySection();
    this.applyMarker();
    this.draw();
    return new Uint8Array(await (await blob).arrayBuffer());
  }

  /** 页面关闭后画布不再存在时调用；之后不能再用 */
  dispose(): void {
    if (this.pending) cancelAnimationFrame(this.pending);
    this.pending = -1; // 不再安排渲染
    this.controls.dispose();
    this.replace(new THREE.Group());
    this.renderer.dispose();
  }

  private setTheme(theme: "light" | "dark"): void {
    const t = THEMES[theme];
    document.body.dataset.theme = theme;
    if (this.bed) { this.scene.remove(this.bed); this.bed.dispose(); }
    this.bed = new THREE.GridHelper(260, 26, t.axis, t.grid); // 每格 10 mm
    this.bed.rotation.x = Math.PI / 2;
    this.bed.position.z = -0.4; // 与零件底面拉开距离，避免剖切时网格线透到切面上
    this.scene.add(this.bed);
    this.line.color.set(t.edge);
    this.mesh.color.set(t.mesh);
    this.invalidate();
  }

  /** 性能测试：可用指定面数的球代替当前模型 */
  bench(seconds: number, triangles?: number): Promise<number> {
    if (triangles) this.showSphere(triangles);
    return this.measureFps(seconds);
  }

  private showSphere(triangles: number): void {
    const n = Math.round(Math.sqrt(triangles / 2));
    this.replace(new THREE.Mesh(new THREE.SphereGeometry(40, n, n), this.surface));
    this.resetView();
  }

  private async measureFps(seconds: number): Promise<number> {
    const start = performance.now(), offset = this.camera.position.clone().sub(this.controls.target), up = new THREE.Vector3(0, 0, 1);
    let frames = 0, now = start;
    while (now - start < seconds * 1000) {
      now = await new Promise<number>((r) => requestAnimationFrame(r));
      this.camera.position.copy(this.controls.target).add(offset.applyAxisAngle(up, 0.02));
      this.camera.lookAt(this.controls.target);
      this.renderer.render(this.scene, this.camera);
      frames++;
    }
    return frames / ((performance.now() - start) / 1000);
  }

  private replace(next: THREE.Object3D): void {
    this.model.traverse((o) => { if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) o.geometry.dispose(); });
    this.model.clear();
    this.model.add(next);
    this.box.setFromObject(this.model);
    this.applyStyle();
    this.applySection();
    this.applyMarker();
    this.invalidate();
  }

  private resize(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.applyInsets();
    if (this.turned) this.invalidate(); else this.refit();
  }

  private invalidate(): void {
    this.pending ||= requestAnimationFrame(() => { this.pending = 0; this.draw(); });
  }

  private draw(): void {
    this.renderer.render(this.scene, this.camera);
    this.drawLabels();
  }

  /** 把画面中心移到没有被控件遮挡的区域中央 */
  private applyInsets(): void {
    const { clientWidth: w, clientHeight: h } = this.canvas, i = this.view.insets;
    if (w && h) this.camera.setViewOffset(w, h, (i.right - i.left) / 2, (i.bottom - i.top) / 2, w, h);
    this.camera.updateProjectionMatrix();
  }

  private applyStyle(): void {
    const style = this.view.style, lines = style === "mesh" || style === "wire";
    const solids: THREE.Mesh[] = [];
    this.model.traverse((o) => { if (o instanceof THREE.Mesh && o.material !== this.inner) solids.push(o); });
    for (const m of solids) {
      let grid = m.children.find((c) => c.name === "mesh");
      if (lines && !grid) {
        grid = new THREE.LineSegments(new THREE.WireframeGeometry(m.geometry), this.mesh);
        grid.name = "mesh";
        m.add(grid);
      }
      if (grid) grid.visible = lines;
      const mat = m.material as THREE.MeshStandardMaterial;
      mat.userData.opacity ??= mat.opacity;
      // 线框模式用全透明而不是隐藏，否则挂在零件上的线也会消失
      const opacity = style === "wire" ? 0 : style === "xray" ? 0.32 : (mat.userData.opacity as number);
      mat.transparent = opacity < 1;
      mat.opacity = opacity;
      mat.depthWrite = opacity === (mat.userData.opacity as number);
      mat.needsUpdate = true;
    }
  }

  private applyMarker(): void {
    const part = this.view.highlight ? this.model.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(this.view.highlight)) : undefined;
    this.marker.visible = !!part;
    if (part) this.marker.box.setFromObject(part).expandByScalar(this.box.getSize(new THREE.Vector3()).length() * 0.01);
  }

  private applySection(): void {
    const on = this.view.tool === "section" && !this.box.isEmpty();
    this.inner.visible = on;
    this.outline.visible = on;
    this.clip(on ? [this.cut] : []);
    if (!on) return;
    const { azimuth, tilt } = this.view.cut ?? { azimuth: 0, tilt: 0 }, a = THREE.MathUtils.degToRad(azimuth), t = THREE.MathUtils.degToRad(tilt);
    const away = new THREE.Vector3(Math.cos(t) * Math.sin(a), -Math.cos(t) * Math.cos(a), Math.sin(t)); // 指向被切掉的一侧
    const { min, max } = this.box, corners = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(i & 1 ? max.x : min.x, i & 2 ? max.y : min.y, i & 4 ? max.z : min.z));
    const reach = corners.map((c) => c.dot(away)), hi = Math.max(...reach), lo = Math.min(...reach);
    const at = hi - (hi - lo) * Math.min(Math.max(this.view.section, 0.01), 0.99);
    this.cut.set(away.clone().negate(), at);
    // 外形框 12 条棱与切面的交点，按绕切面的角度排成一圈
    const points: THREE.Vector3[] = [];
    for (let i = 0; i < 8; i++) for (const bit of [1, 2, 4]) {
      const j = i | bit, d = reach[j] - reach[i];
      if (j !== i && (reach[i] - at) * (reach[j] - at) <= 0 && Math.abs(d) > 1e-9) points.push(corners[i].clone().lerp(corners[j], (at - reach[i]) / d));
    }
    const center = points.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(points.length || 1);
    const u = new THREE.Vector3(1, 0, 0).cross(away).lengthSq() > 0.01 ? new THREE.Vector3(1, 0, 0).cross(away).normalize() : new THREE.Vector3(0, 1, 0).cross(away).normalize(), v = away.clone().cross(u);
    const turn = (p: THREE.Vector3) => { const q = p.clone().sub(center); return Math.atan2(q.dot(v), q.dot(u)); };
    this.outline.geometry.dispose(); // 点数会变，不能原地改写
    this.outline.geometry = new THREE.BufferGeometry().setFromPoints(points.sort((p, q) => turn(p) - turn(q)));
  }

  facing(): CutAngles {
    const d = this.camera.position.clone().sub(this.controls.target).normalize();
    return { azimuth: Math.round((THREE.MathUtils.radToDeg(Math.atan2(d.x, -d.y)) + 360) % 360) % 360, tilt: Math.round(THREE.MathUtils.radToDeg(Math.asin(d.z))) };
  }

  private clip(planes: THREE.Plane[]): void {
    this.model.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.LineSegments) (o.material as THREE.Material).clippingPlanes = planes;
    });
  }

  private drawLabels(): void {
    if (this.view.tool !== "measure" || this.box.isEmpty()) { if (this.overlay.childNodes.length) this.overlay.replaceChildren(); return; }
    const { min: a, max: b } = this.box, { clientWidth: w, clientHeight: h } = this.canvas, gap = b.distanceTo(a) * 0.045;
    const number = new Intl.NumberFormat(this.view.locale, { useGrouping: false, minimumFractionDigits: 1, maximumFractionDigits: 1 });
    const at = (x: number, y: number, z: number) => { const p = new THREE.Vector3(x, y, z).project(this.camera); return [((p.x + 1) / 2) * w, ((1 - p.y) / 2) * h]; };
    const el = (tag: string, attrs: Record<string, number>, text?: string) => {
      const e = document.createElementNS("http://www.w3.org/2000/svg", tag);
      for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v.toFixed(1));
      if (text !== undefined) e.textContent = text;
      return e;
    };
    const { labels } = this.view;
    this.overlay.replaceChildren(...([
      [at(a.x, a.y - gap, a.z), at(b.x, a.y - gap, a.z), labels.w, b.x - a.x],
      [at(a.x - gap, a.y, a.z), at(a.x - gap, b.y, a.z), labels.d, b.y - a.y],
      [at(a.x - gap, b.y + gap, a.z), at(a.x - gap, b.y + gap, b.z), labels.h, b.z - a.z],
    ] as [number[], number[], string, number][]).flatMap(([p, q, label, value]) => {
      const text = label.replace("{n}", number.format(value)), x = (p[0] + q[0]) / 2, y = (p[1] + q[1]) / 2, tw = text.length * 7.6 + 14;
      return [el("line", { x1: p[0], y1: p[1], x2: q[0], y2: q[1] }), el("circle", { cx: p[0], cy: p[1], r: 2.5 }), el("circle", { cx: q[0], cy: q[1], r: 2.5 }),
        el("rect", { x: x - tw / 2, y: y - 10, width: tw, height: 20, rx: 10 }), el("text", { x, y: y + 4 }, text)];
    }));
  }
}
