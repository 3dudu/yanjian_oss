// 每项功能的效果图：由引擎渲染，也用作操作面板的图标
const PLAIN = "part = box(50, 40, 14, z0=0)", CUBE = "part = box(34, 34, 34, z0=0)", TALL = "part = box(16, 16, 60, z0=0)", STRIP = "part = box(80, 20, 4, z0=0)";
const PAIR = "part = box(34, 34, 20, z0=0)\nother = cyl(12, 40, segs=96, z0=0, at=(17, 0, 0))";
const SMALL = "part = box(14, 14, 14, z0=0)", ROUND = "part = sphere(20, segs=48) | align_z0(0)";
const POST = "part = box(20, 20, 12, z0=0) | bevel(vertical, 4, segs=6)\nother = cyl(7, 44, segs=96, z0=0, at=(26, 0, 0))";
/** 没有列出的功能用 CUBE */
const DEMOS = {
  engrave: { base: PLAIN, text: "言件", values: { depth: 3, size: 19 } }, emboss: { base: PLAIN, text: "言件", values: { depth: 4, size: 19 } }, text: { text: "言件", values: { thick: 6 } },
  grooves: { base: PLAIN, values: { depth: 3 } }, hole: { base: PLAIN, values: { dia: 18 } }, corners: { base: PLAIN, values: { dia: 7, margin: 9 } }, holering: { base: PLAIN, values: { dia: 6, ring: 28 } },
  countersink: { base: PLAIN, values: { dia: 10, head: 22, sink: 6 } }, threadhole: { base: PLAIN, values: { dia: 22, pitch: 3 } },
  blend: { base: PAIR, values: { r: 8 } }, hull: { base: POST }, add: { base: PAIR }, cut: { base: PAIR }, intersect: { base: PAIR },
  fillet: { values: { r: 8 } }, chamfer: { values: { r: 8 } }, shell: { values: { wall: 4 } }, extrude: { base: PLAIN, values: { len: 20 } }, inset: { values: { margin: 5, depth: 10 } }, subsurf: { values: { level: 2 } },
  move: { base: `${SMALL}\nother = box(30, 30, 3, at=(0, 0, -1.5))`, values: { x: 22, z: 14 } }, rot: { base: PLAIN, choices: { axis: "x" }, values: { angle: 35 } }, scale: { base: `${SMALL}\nother = box(14, 14, 14, z0=0, at=(30, 0, 0))`, values: { pct: 200 } },
  mirror: { base: "part = extrude2d([(0, 0), (24, 0), (0, 30)], 0, 12)", values: { gap: 6 } }, array: { base: SMALL }, radial: { base: SMALL, values: { r: 28 } }, ground: { base: "part = sphere(16, segs=64, at=(0, 0, 16))\nother = box(44, 44, 2, at=(0, 0, -1))" },
  remove: { base: PAIR }, bend: { base: STRIP, values: { angle: 130 } }, twist: { base: TALL, values: { angle: 120 } }, taper: { base: "part = box(34, 34, 44, z0=0)", values: { pct: 35 } }, shear: { base: "part = box(26, 26, 40, z0=0)", values: { angle: 28 } },
  follow: { base: STRIP, values: { rise: 18 } }, noise: { values: { amount: 3 } }, split: { base: ROUND, values: { z: 22 } }, decimate: { base: ROUND, values: { pct: 10 } }, remesh: { base: ROUND }, facecolor: { base: CUBE }, material: { base: ROUND, choices: { material: "brass" } }, color: { base: ROUND },
  vase: { values: { dia: 50 } }, gear: { values: { teeth: 14, mod: 3, h: 12, bore: 12 } }, helical: { values: { teeth: 14, mod: 3, h: 16, bore: 12, angle: 28 } }, ringgear: { values: { teeth: 24, mod: 2, h: 10 } }, bevelgear: { values: { teeth: 16, mod: 3, face: 10, bore: 10 } }, rod: { values: { dia: 16, pitch: 3, len: 40 } }, worm: { values: { mod: 2.5 } }, insert: { values: { dia: 12, hole: 6, h: 14, depth: 10 } },
  wave: { values: { w: 50, amp: 4, n: 2 } }, squircle: { values: { h: 10 } }, plate: { values: { h: 8, r: 12 } }, arch: { values: { d: 24, h: 40, thick: 6 } }, spring: { values: { dia: 26, thick: 4, pitch: 9, turns: 4 } }, angle: { values: { thick: 6 } },
};

/** 示例的完整内容。文字类功能按语言换字 */
export function demoOf(op, lang = "zh-Hans") {
  const d = DEMOS[op.id] ?? {};
  return { base: op.target === "new" ? "" : d.base ?? CUBE, choices: d.choices ?? {}, values: d.values ?? {}, text: d.text && (lang === "en" ? "ABC" : d.text) };
}

export async function picture(kit, op, size) {
  const demo = demoOf(op), box = demo.base ? (await kit.run(demo.base)).boxes.part : undefined;
  const r = kit.compose({ op: op.id, script: demo.base, part: "part", box, other: "other", choices: demo.choices, text: demo.text, values: demo.values, labels: {} });
  await kit.run(r.script);
  return kit.icon(size);
}
