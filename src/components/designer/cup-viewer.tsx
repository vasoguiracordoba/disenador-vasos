"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { PieceIcon } from "./piece-icon";

// Centimetres. The printed sheet forms one complete turn around the cup.
const radius = 27 / (2 * Math.PI);
const halfHeight = 10.5;

function embossing() {
  const tile = document.createElement("canvas");
  tile.width = tile.height = 64;
  const ctx = tile.getContext("2d")!;
  ctx.fillStyle = "#777";
  ctx.fillRect(0, 0, 64, 64);
  for (const [x, y] of [[16, 16], [48, 48]]) {
    const relief = ctx.createRadialGradient(x, y, 0, x, y, 14);
    relief.addColorStop(0, "white");
    relief.addColorStop(1, "#777");
    ctx.fillStyle = relief;
    ctx.fillRect(x - 14, y - 14, 28, 28);
  }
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
      const stop = subscribe(canvas => {
        setFallbackTexture(canvas.toDataURL());
        capture(() => {
          const sample = document.createElement("canvas");
          sample.width = 480; sample.height = 440;
          const ctx = sample.getContext("2d")!;
          ctx.fillStyle = "#f5f7fa"; ctx.fillRect(0, 0, 480, 440);
          for (let face = 0; face < 2; face++) {
            for (let x = 0; x < 164; x++) {
              const u = .25 + face * .5 + Math.asin((x + .5) / 82 - 1) / (2 * Math.PI);
              ctx.drawImage(canvas, u * canvas.width, 0, 1, canvas.height, 36 + face * 236 + x, 18, 1, 400);
            }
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
    const bump = embossing();
    const ink = new T.MeshStandardMaterial({ roughness: 0.42, metalness: 0.18, bumpMap: bump, bumpScale: 0.035 });
    const steel = new T.MeshStandardMaterial({ color: 0xd9dbde, roughness: 0.22, metalness: 0.94 });
    const inside = steel.clone();
    inside.side = T.BackSide;
    const add = (geometry: T.BufferGeometry, material: T.Material) => {
      const part = new T.Mesh(geometry, material);
      scene.add(part);
      return part;
    };
    add(new T.CylinderGeometry(radius, radius, 21, 128, 1, true, -Math.PI / 2), ink);
    add(new T.CylinderGeometry(radius - .09, radius - .09, 21, 128, 1, true), inside);
    add(new T.CylinderGeometry(radius, radius, .15, 128), steel).position.y = -halfHeight + .075;
    for (const y of [-halfHeight, halfHeight]) {
      const rim = add(new T.TorusGeometry(radius - .04, .09, 12, 128), steel);
      rim.rotation.x = Math.PI / 2;
      rim.position.y = y;
    }
    const handle = [[-radius + .1, 6], [-7, 5.6], [-7.6, 4.5], [-7.8, 0], [-7, -3], [-radius + .1, -5.3]];
    const curve = new T.CatmullRomCurve3(handle.map(([x, y]) => new T.Vector3(x, y, 0)));
    add(new T.TubeGeometry(curve, 60, .105, 10, false), steel);
    // Metal comb resting alongside the cup, with a sleeve around the tines.
    const scraper = new T.Group();
    scraper.rotation.z = .14;
    scraper.position.set(-radius - .6, 0, 1.6);
    scene.add(scraper);
    for (let i = 0; i < 7; i++) {
      const tine = new T.Mesh(new T.CylinderGeometry(.055, .055, 12, 10), steel);
      tine.position.set((i - 3) * .12, 4, 0);
      scraper.add(tine);
    }
    const grip = new T.Mesh(new T.CylinderGeometry(.47, .47, 9, 24), steel);
    grip.scale.z = .50;
    grip.position.y = -6.35;
    scraper.add(grip);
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
      if (!canvas.width || !canvas.height) return;
      context.fillStyle = "#fff";
      context.fillRect(0, 0, print.width, print.height);
      context.drawImage(canvas, 0, 0, print.width, print.height);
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
      for (const resource of [ink, steel, inside, bump, wrap, lighting, renderer]) resource.dispose();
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
