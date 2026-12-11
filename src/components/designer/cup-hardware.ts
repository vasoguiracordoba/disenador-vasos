import * as T from "three";
import { circumference, fold, outerHeight, radius, sheetHeight, sheetWidth } from "@/lib/print-layout";

const halfHeight = outerHeight / 2;
const around = 128;

function baseStamp() {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 512;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#7e8790";
  ctx.fillRect(0, 0, 512, 512);
  for (let r = 16; r < 362; r += 2) {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.strokeStyle = r % 6 === 0 ? "#ffffff0a" : "#121b240a";
    ctx.stroke();
  }
  ctx.textAlign = "right";
  ctx.textBaseline = "middle";
  ctx.font = "700 74px Georgia, serif";
  ctx.fillStyle = "#d2d8dd";
  ctx.fillText("Vaso", 422, 179);
  ctx.font = "700 119px Georgia, serif";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "#d4dade";
  ctx.strokeText("Güira", 422, 276);
  const stamp = new T.CanvasTexture(canvas);
  stamp.colorSpace = T.SRGBColorSpace;
  return stamp;
}

export function createCupHardware(relief: T.Texture) {
  const group = new T.Group();
  const steel = new T.MeshStandardMaterial({ color: 0xdfe2e6, roughness: .24, metalness: .91 });
  const polished = new T.MeshStandardMaterial({ color: 0xe1e4e7, roughness: .18, metalness: .95 });
  const joint = new T.MeshStandardMaterial({ color: 0x747e88, roughness: .34, metalness: .84 });
  const liner = new T.MeshStandardMaterial({ color: 0x0d0f12, roughness: .35, metalness: .06, envMapIntensity: .36 });
  const metalRelief = relief.clone();
  metalRelief.repeat.set(68 * circumference / sheetWidth, 53 * outerHeight / sheetHeight);
  const shell = new T.MeshStandardMaterial({
    color: 0xe4e7eb, roughness: .29, metalness: .88, normalMap: metalRelief,
    normalScale: new T.Vector2(.85, .85),
  });
  const stamp = baseStamp();
  const engraved = new T.MeshStandardMaterial({
    map: stamp, bumpMap: stamp, bumpScale: .014, roughness: .34, metalness: .74,
  });

  function add(geometry: T.BufferGeometry, material: T.Material) {
    const mesh = new T.Mesh(geometry, material);
    group.add(mesh);
    return mesh;
  }

  function revolve(profile: [number, number][], material: T.Material, start = 0, sweep = Math.PI * 2) {
    return add(new T.LatheGeometry(profile.map(([r, y]) => new T.Vector2(r, y)), around, start, sweep), material);
  }

  const bottom = -halfHeight;
  const top = halfHeight;
  add(new T.CylinderGeometry(radius - .055, radius - .055, outerHeight, around, 1, true), shell);
  // The thin folded join sits in the middle of the exposed, embossed steel panel.
  const seamAngle = -Math.PI / 2;
  const seamHeight: [number, number][] = [[radius - .034, bottom + .09], [radius - .034, top - .08]];
  revolve(seamHeight, polished, seamAngle - .022, .044);
  revolve([[radius - .028, bottom + .09], [radius - .028, top - .08]], joint, seamAngle - .004, .008);

  // A pressed base with a rolled outer lip, a recessed dish and a raised inner ring.
  revolve([
    [0, bottom + .32], [2.23, bottom + .32], [2.39, bottom + .29], [2.49, bottom + .17],
    [2.56, bottom + .075], [2.65, bottom + .057], [2.75, bottom + .19], [2.87, bottom + .36],
    [3.17, bottom + .52], [3.53, bottom + .60], [3.96, bottom + .57], [4.36, bottom + .43], [4.72, bottom + .19],
    [radius - .17, bottom + .025], [radius - .085, bottom - .018], [radius - .035, bottom + .018],
    [radius - .026, bottom + .075], [radius - .08, bottom + .13],
  ], polished);
  const emblem = add(new T.CircleGeometry(2.24, 96), engraved);
  emblem.rotation.x = Math.PI / 2;
  emblem.position.y = bottom + .316;

  const floor = bottom + fold + .24;
  // Trace the rounded lip, wall and concentric rings stamped into the inner floor.
  revolve([
    [radius - .115, top - .25], [radius - .115, top - .045], [radius - .15, top + .005],
    [radius - .22, top + .035], [radius - .295, top + .015], [radius - .35, top - .06],
    [radius - .38, top - .23], [radius - .47, floor + .58], [radius - .55, floor + .27],
    [radius - .72, floor + .07], [radius - .92, floor], [2.25, floor], [2.05, floor + .025],
    [1.94, floor + .14], [1.83, floor + .18], [1.72, floor + .085], [1.56, floor + .055],
    [1.44, floor + .16], [1.32, floor + .18], [1.21, floor + .065], [.98, floor + .055],
    [.85, floor + .14], [.73, floor + .15], [.58, floor + .05], [.33, floor + .042],
    [.17, floor + .11], [0, floor + .11],
  ], liner);
  revolve([
    [radius - .065, top - .055], [radius - .052, top], [radius - .092, top + .038],
    [radius - .17, top + .038], [radius - .20, top + .02],
  ], polished);

  // A rounded steel strip follows a single bent profile, including the two welded ends.
  const upper = 6.0, lower = -5.65;
  const handlePath = new T.CatmullRomCurve3([
    [-radius + .03, upper], [-radius - .38, upper - .24], [-radius - 1.52, upper - .70],
    [-radius - 2.20, upper - 1.52], [-radius - 2.57, 1.6], [-radius - 2.61, -1.75],
    [-radius - 2.14, -3.86], [-radius - 1.36, -4.78], [-radius + .03, lower],
  ].map(([x, y]) => new T.Vector3(x, y, 0)));
  const edge = (t: number, side: number) => {
    const point = handlePath.getPoint(t), tangent = handlePath.getTangent(t);
    return new T.Vector2(point.x - side * .065 * tangent.y, point.y + side * .065 * tangent.x);
  };
  const ribbon = new T.Shape(Array.from({ length: 57 }, (_, i) => edge(i / 56, 1))
    .concat(Array.from({ length: 57 }, (_, i) => edge(1 - i / 56, -1))));
  ribbon.closePath();
  add(new T.ExtrudeGeometry(ribbon, {
    depth: 1.51, bevelEnabled: true, bevelSize: .016, bevelThickness: .018, bevelSegments: 2, steps: 1,
  }), steel).position.z = -.755;

  const fastenerGeometry = new T.SphereGeometry(1, 16, 10);
  for (const [y, isUpper] of [[upper, true], [lower, false]] as const) {
    const tab = new T.Shape();
    tab.moveTo(-.59, -.42);
    tab.lineTo(.59, -.42);
    tab.quadraticCurveTo(.78, -.42, .78, -.23);
    tab.lineTo(.78, .29);
    tab.quadraticCurveTo(.78, .58, .51, .64);
    tab.quadraticCurveTo(0, .73, -.51, .64);
    tab.quadraticCurveTo(-.78, .58, -.78, .29);
    tab.lineTo(-.78, -.23);
    tab.quadraticCurveTo(-.78, -.42, -.59, -.42);
    const mount = add(new T.ExtrudeGeometry(tab, {
      depth: .065, bevelEnabled: true, bevelSize: .03, bevelThickness: .02, bevelSegments: 2, curveSegments: 8,
    }), polished);
    mount.rotation.set(isUpper ? 0 : Math.PI, -Math.PI / 2, 0, "YXZ");
    mount.position.set(-radius + .038, y + (isUpper ? .21 : -.21), 0);
    for (const z of [-.34, .34]) {
      const weld = add(fastenerGeometry, steel);
      weld.scale.set(.066, .174, .174);
      weld.position.set(-radius - .045, y + (isUpper ? .43 : -.43), z);
      const spot = add(fastenerGeometry, joint);
      spot.scale.set(.032, .103, .103);
      spot.position.set(-radius - .102, weld.position.y, z);
    }
  }

  return {
    group,
    dispose() {
      const geometries = new Set<T.BufferGeometry>();
      group.traverse(part => { if (part instanceof T.Mesh) geometries.add(part.geometry); });
      for (const geometry of geometries) geometry.dispose();
      for (const resource of [steel, polished, joint, liner, shell, engraved, metalRelief, stamp]) resource.dispose();
    },
  };
}
