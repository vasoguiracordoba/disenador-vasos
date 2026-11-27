"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { PieceIcon } from "./piece-icon";
import { circumference, drawCupFace, fold, outerHeight, printAngle, printStart, printStrip, radius, sheetHeight, sheetWidth } from "@/lib/print-layout";

// All lengths are in centimetres. Angles start at +Z; the handle sits at -X.
const halfHeight = outerHeight / 2;

function foldedSheet() {
  // Trace the lower return, exterior and upper return. The V coordinate is
  // distance along the original sheet, so artwork crosses each lip continuously.
  const lip = .10;
  const turn = Math.PI * lip / 2;
  const profile: T.Vector2[] = [];
  const heights: number[] = [];
  function point(r: number, y: number, distance: number) {
    profile.push(new T.Vector2(r, y));
    heights.push(distance / sheetHeight);
  }
  point(radius - 2 * lip, -halfHeight + fold - turn * 2, 0);
  for (let i = 0; i <= 12; i++) {
    const a = i * Math.PI / 12;
    point(radius - lip - lip * Math.cos(a), -halfHeight - lip * Math.sin(a), fold - 2 * turn + lip * a);
  }
  for (let i = 0; i <= 12; i++) {
    const a = i * Math.PI / 12;
    point(radius - lip + lip * Math.cos(a), halfHeight + lip * Math.sin(a), sheetHeight - fold + lip * a);
  }
  point(radius - 2 * lip, halfHeight - fold + turn * 2, sheetHeight);
  const geometry = new T.LatheGeometry(profile, 160, printStart, printAngle);
  const uv = geometry.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, heights[i % profile.length]);
  return geometry;
}

function embossing() {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 64;
  const ctx = tile.getContext("2d")!;
  // Tangent-space normals keep the pressed dots legible under studio reflections.
  const pixels = ctx.createImageData(64, 64);
  for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) {
    const center = x < 32 ? 16 : 48;
    const dx = (x - center) / 16, dy = (center - y) / 16;
    const slope = 2.4 * Math.max(0, 1 - dx * dx - dy * dy);
    const length = Math.hypot(dx * slope, dy * slope, 1);
    const offset = (y * 64 + x) * 4;
    pixels.data[offset] = 127.5 * (1 + dx * slope / length);
    pixels.data[offset + 1] = 127.5 * (1 + dy * slope / length);
    pixels.data[offset + 2] = 127.5 * (1 + 1 / length);
    pixels.data[offset + 3] = 255;
  }
  ctx.putImageData(pixels, 0, 0);
  const map = new T.CanvasTexture(tile);
  map.wrapS = map.wrapT = T.RepeatWrapping;
  map.repeat.set(68, 53);
  return map;
}

export default function CupViewer({ subscribe, capture, children }: { capture: (snapshot: (() => string) | null) => void; subscribe: (listener: (canvas: HTMLCanvasElement) => void) => () => void; children: (texture: string | null) => ReactNode }) {
  const host = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDialogElement>(null);
  const toggle = useRef<HTMLButtonElement>(null);
  const [expanded, setExpanded] = useState(false);
  function changeView(full: boolean) {
    const dialog = stage.current;
    if (!dialog) return;
    dialog.close();
    if (full) dialog.showModal();
    else dialog.show();
    sceneAPI.current?.setExpanded(full);
    setExpanded(full);
    toggle.current?.focus({ preventScroll: true });
  }
  const sceneAPI = useRef<{ face: (back: boolean) => void; setExpanded: (full: boolean) => void; zoom: (factor: number) => void; fit: () => void } | null>(null);
  const [unavailable, setUnavailable] = useState(false);

  const [fallbackTexture, setFallbackTexture] = useState<string | null>(null);

  useEffect(() => {
    const panel = host.current!;
    let renderer: T.WebGLRenderer;
    try { renderer = new T.WebGLRenderer({ antialias: true, alpha: true }); }
    catch {
      queueMicrotask(() => setUnavailable(true));
      const faces = document.createElement("canvas");
      const width = 164;
      faces.width = width * 2;
      faces.height = Math.round(width * outerHeight / (2 * radius));
      const projection = faces.getContext("2d")!;
      const stop = subscribe(canvas => {
        for (let face = 0; face < 2; face++) {
          drawCupFace(canvas, projection, face, width, faces.height, face * width);
        }
        setFallbackTexture(faces.toDataURL());
        capture(() => {
          const sample = document.createElement("canvas");
          sample.width = 480; sample.height = 440;
          const ctx = sample.getContext("2d")!;
          ctx.fillStyle = "#f5f7fa"; ctx.fillRect(0, 0, 480, 440);
          for (let face = 0; face < 2; face++) {
            ctx.drawImage(faces, face * width, 0, width, faces.height, 36 + face * 236, (sample.height - faces.height) / 2, width, faces.height);
          }
          return sample.toDataURL("image/png");
        });
      });
      return () => { stop(); capture(null); };
    }
    // Drawing-buffer pixels must never contribute to the observed panel size.
    Object.assign(renderer.domElement.style, {
      position: "absolute", inset: "0", width: "100%", height: "100%", display: "block",
    });
    panel.appendChild(renderer.domElement);
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    camera.position.set(0, 5, 45);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    controls.enableZoom = false;
    const studio = new RoomEnvironment();
    const generator = new T.PMREMGenerator(renderer);
    const lighting = generator.fromScene(studio);
    scene.environment = lighting.texture;
    studio.dispose();
    generator.dispose();
    const relief = embossing();
    const ink = new T.MeshStandardMaterial({ roughness: 0.42, metalness: 0.18, normalMap: relief, normalScale: new T.Vector2(.48, .48) });
    const steel = new T.MeshStandardMaterial({ color: 0xd9dbde, roughness: 0.22, metalness: 0.94 });
    const shell = steel.clone();
    shell.side = T.DoubleSide;
    shell.normalMap = relief.clone();
    shell.normalMap.repeat.set(68 * circumference / sheetWidth, 53 * outerHeight / sheetHeight);
    shell.normalScale.set(.75, .75);
    const add = (geometry: T.BufferGeometry, material: T.Material) => {
      const part = new T.Mesh(geometry, material);
      scene.add(part);
      return part;
    };
    add(foldedSheet(), ink);
    add(new T.CylinderGeometry(radius - .09, radius - .09, outerHeight, 160, 1, true), shell);
    add(new T.CylinderGeometry(radius - .09, radius - .09, .12, 160), steel).position.y = -halfHeight + fold;
    const plastic = new T.MeshStandardMaterial({ color: 0x171719, roughness: .62, metalness: 0 });
    const lipY = halfHeight - .12;
    const floorY = -halfHeight + fold + .24;
    // Revolve the rounded lip, inner wall and floor as one open drinking cup.
    const liner = [
      new T.Vector2(radius - .18, lipY - .12),
      new T.Vector2(radius - .18, lipY),
      new T.Vector2(radius - .24, lipY + .045),
      new T.Vector2(radius - .30, lipY),
      new T.Vector2(radius - .32, lipY - .12),
      new T.Vector2(radius - .48, floorY + .28),
      new T.Vector2(radius - .55, floorY + .08),
      new T.Vector2(radius - .72, floorY),
      new T.Vector2(0, floorY),
    ];
    add(new T.LatheGeometry(liner, 160), plastic);
    for (const y of [-halfHeight, halfHeight]) {
      const rim = add(new T.TorusGeometry(radius - .10, .07, 12, 160), steel);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = y;
    }
    const handle = [[-radius + .1, 6], [-7, 5.6], [-7.6, 4.5], [-7.8, 0], [-7, -3], [-radius + .1, -5.3]];
    const curve = new T.CatmullRomCurve3(handle.map(([x, y]) => new T.Vector3(x, y, 0)));
    // The grip is a bent flat strip with its broad face toward the handle seam.
    const strip = new T.Shape();
    const edge = (t: number, side: number) => {
      const p = curve.getPoint(t), tangent = curve.getTangent(t);
      return new T.Vector2(p.x - side * .055 * tangent.y, p.y + side * .055 * tangent.x);
    };
    const outline = Array.from({length: 61}, (_, i) => edge(i / 60, 1))
      .concat(Array.from({length: 61}, (_, i) => edge(1 - i / 60, -1)));
    strip.setFromPoints(outline);
    strip.closePath();
    add(new T.ExtrudeGeometry(strip, {depth: 1.5, bevelEnabled: false}), steel).position.z = -.75;
    for (const y of [6, -5.3]) {
      add(new T.BoxGeometry(.14, 1.3, 1.55), steel).position.set(-radius, y, 0);
      for (const z of [-.48, .48]) {
        const rivet = add(new T.SphereGeometry(.19, 16, 10), steel);
        rivet.scale.x = .45;
        rivet.position.set(-radius - .08, y + (y > 0 ? .35 : -.35), z);
      }
    }
    // Metal comb resting alongside the cup, with a sleeve around the tines.
    const scraper = new T.Group();
    scraper.rotation.z = .14;
    for (let i = 0; i < 7; i++) {
      const tine = new T.Mesh(new T.CylinderGeometry(.055, .055, 12, 10), steel);
      tine.position.set((i - 3) * .12, 4, 0);
      scraper.add(tine);
    }
    const grip = new T.Mesh(new T.CylinderGeometry(.47, .47, 9, 24), steel);
    grip.scale.z = .50;
    grip.position.y = -6.35;
    scraper.add(grip);
    // Keep the entire tilted comb outside the tangent plane of the printed wall.
    const scraperClearance = .3; // centimetres
    const innerEdge = new T.Box3().setFromObject(scraper, true).max.x;
    scraper.position.set(-radius - scraperClearance - innerEdge, 0, 1.6);
    scene.add(scraper);
    const bounds = new T.Box3().setFromObject(scene, true);
    const sphere = bounds.getBoundingSphere(new T.Sphere());
    const halfSize = bounds.getSize(new T.Vector3()).multiplyScalar(.5);
    controls.target.copy(sphere.center);
    camera.position.add(sphere.center);
    controls.update();
    const render = () => renderer.render(scene, camera);
    controls.addEventListener("change", render);
    function frame() {
      const { clientWidth: w, clientHeight: h } = panel;
      if (!w || !h) return;
      const aspect = w / h;
      if (controls.enableZoom) {
        // Project the actual print and hardware bounds onto the current view.
        camera.updateMatrixWorld();
        const projectedHalfSize = (axis: number) => {
          const v = new T.Vector3().setFromMatrixColumn(camera.matrixWorld, axis);
          return Math.abs(v.x) * halfSize.x + Math.abs(v.y) * halfSize.y + Math.abs(v.z) * halfSize.z;
        };
        const availableHeight = Math.max(h * .55, h - 120);
        camera.top = Math.max(projectedHalfSize(1) * h / availableHeight, projectedHalfSize(0) / (.90 * aspect));
      } else camera.top = sphere.radius * 1.1 / Math.min(1, aspect);
      camera.bottom = -camera.top;
      camera.right = camera.top * aspect;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h, false);
      render();
    }
    const resize = new ResizeObserver(frame);
    resize.observe(panel);
    const print = document.createElement("canvas");
    print.width = 1080;
    print.height = 840;
    const context = print.getContext("2d")!;
    const wrap = new T.CanvasTexture(print);
    wrap.generateMipmaps = false;
    wrap.minFilter = T.LinearFilter;
    wrap.colorSpace = T.SRGBColorSpace;
    ink.map = wrap;
    ink.needsUpdate = true;
    const unsubscribe = subscribe(canvas => {
      const strip = printStrip(canvas.width);
      if (!strip.width || !canvas.height) return;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, print.width, print.height);
      context.drawImage(canvas, strip.x, 0, strip.width, canvas.height, 0, 0, print.width, print.height);
      wrap.needsUpdate = true;
      render();
    });
    capture(() => { render(); return renderer.domElement.toDataURL("image/png"); });
    sceneAPI.current = {
      setExpanded(full) {
        controls.enableZoom = full;
        controls.minZoom = .65;
        controls.maxZoom = 3;
        camera.zoom = 1;
        frame();
      },
      zoom(factor) {
        camera.zoom = T.MathUtils.clamp(camera.zoom * factor, controls.minZoom, controls.maxZoom);
        camera.updateProjectionMatrix();
        render();
      },
      fit() { camera.zoom = 1; frame(); },
      face(back) { camera.position.set(0, 5, back ? -45 : 45).add(controls.target); controls.update(); render(); }
    };
    return () => {
      capture(null);
      sceneAPI.current = null;
      unsubscribe();
      resize.disconnect();
      controls.dispose();
      scene.traverse(part => { if (part instanceof T.Mesh) part.geometry.dispose(); });
      for (const resource of [ink, steel, plastic, shell, relief, wrap, lighting, renderer]) resource.dispose();
      shell.normalMap?.dispose();
      renderer.domElement.remove();
    };
  }, [subscribe, capture]);
  return <section className="cup-viewer" aria-label="Vista 3D del vaso">
    <dialog open ref={stage} className="cup-stage" aria-label="Previsualización del vaso"
      onCancel={event => { event.preventDefault(); changeView(false); }}>
      <div ref={host} hidden={unavailable} className="cup-viewport"
        style={{ position: "relative", width: "100%", contain: "strict", overflow: "hidden" }} />
      {unavailable && <><p>La vista 3D requiere WebGL 2. Vista del frente y dorso:</p>{children(fallbackTexture)}</>}
      <button type="button" ref={toggle} className="cup-expand" aria-label={expanded ? "Volver al editor" : "Ampliar vista del vaso"}
        title={expanded ? "Volver al editor" : "Ampliar vista del vaso"} onClick={() => changeView(!expanded)}>
        <PieceIcon name={expanded ? "Cerrar" : "Ampliar"} />
      </button>
      {expanded && !unavailable && <div className="cup-zoom" role="group" aria-label="Zoom del vaso">
        <button type="button" aria-label="Alejar vaso" onClick={() => sceneAPI.current?.zoom(.8)}>−</button>
        <button type="button" onClick={() => sceneAPI.current?.fit()}>Ajustar</button>
        <button type="button" aria-label="Acercar vaso" onClick={() => sceneAPI.current?.zoom(1.25)}>+</button>
      </div>}
    </dialog>
    {!unavailable &&
      <div className="viewer-caption"><p>Arrastrá para girar el vaso.</p></div>}
  </section>;
}
