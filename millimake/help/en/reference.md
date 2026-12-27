# Quick reference

Units are millimeters and degrees. Trigonometric functions use radians. For every basic shape, `at=(x, y, z)` sets the center, `z0=` sets the height of the base, and `rot=(x, y, z)` sets the angle.

## Basic shapes

| Code | Shape |
|---|---|
| `box(width, depth, height)` | Box |
| `cyl(radius, height, segs=96)` | Cylinder; `segs=6` makes a hexagonal prism |
| `cone(bottom radius, top radius, height, segs=96)` | Cone |
| `sphere(radius, segs=96)` | Sphere |
| `ellipsoid(half width, half depth, half height)` | Ellipsoid |
| `capsule(radius, straight length)` | Capsule |
| `torus(ring radius, bar radius, segs=96)` | Ring |
| `pipe(outer radius, inner radius, height)` | Pipe |
| `gear(teeth, module=module, h=thickness)` | Gear; `helix=` slants the teeth, `internal=true` puts them inside |
| `thread(root radius, crest radius, pitch, turns)` | Thread |
| `text3d("text", height=height, depth=thickness, font="cn.ttf")` | 3D text |
| `hole(diameter, length)` | Drill with compensation, centered on the origin |

## Flat shapes and curves

| Code | Notes |
|---|---|
| `rect2d(width, height, r=radius)` | Rectangle |
| `circle2d(radius)`, `ellipse2d(half width, half height)` | Circle, ellipse |
| `slot2d(length, width)`, `regpoly2d(sides, radius)` | Slot, regular polygon |
| `fillet2d(r)`, `chamfer2d(d)`, `offset2d(d)` | Round, chamfer, grow |
| `union2d(b)`, `cut2d(b)`, `intersect2d(b)` | Combine |
| `extrude2d(z0, z1)` | Extrude |
| `revolve([(r, z), …])` | Revolve |
| `loft([(z, section), …])` | Loft |
| `bezier([point, …])`, `nurbs([point, …])` | 3D curves |
| `tube(curve, r=)`, `sweep(section, curve)` | Follow a curve |

## Combine and shape

| Code | Notes |
|---|---|
| `add(b)`, `cut(b)`, `intersect(b)` | Join, cut, intersect; the first two accept `at=[…]` |
| `smooth_add(b, r)` | Smooth join |
| `hull(a, b)` | Hull |
| `bevel(edges, size, segs=)` | Chamfer or round. Edges: `sharp` `vertical` `top_rim` `bottom_rim` |
| `shell(wall, open_top=true)` | Shell |
| `extrude(face, length)`, `inset(face, margin, depth=)` | Pull or inset a face. Faces: `top` `bottom` `front` `back` `left` `right` |
| `subsurf(levels=1)` | Smooth by subdivision |

## Placement and arrays

| Code | Notes |
|---|---|
| `move(x, y, z)`, `rot(x, y, z)`, `scale(x, y, z)` | Move, rotate, scale |
| `mirror(x)` | Mirrors and keeps the original; `union=false` keeps only the flipped one |
| `array(count, step=(x, y, z))` | Linear array |
| `radial(count, r=radius, axis=z)` | Circular array |
| `align(axis, min\|center\|max, value)`, `align_z0(0)` | Align, place on bed |
| `on(base, gap=0)` | Place on top of another part |

## Mesh and appearance

| Code | Notes |
|---|---|
| `bisect(normal=, offset=)` | Cut with a plane |
| `decimate(ratio=0.5)`, `remesh(voxel_size=)`, `repair()` | Reduce, rebuild, repair |
| `color(r, g, b)`, `mat("name", color=, metallic=, roughness=)` | Color, material; `faces=top` colors one face |

## Limits

- 10 seconds per calculation and 200,000 triangles per part.
- 512 items per loop or list, and 256 copies per array.
- `segs` is 1–8 for rounded edges and 3–128 for revolves and pipes.
- Imported files can be up to 32 MB.
