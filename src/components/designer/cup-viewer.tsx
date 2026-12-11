"use client";

import { useEffect, useRef, useState, type RefObject } from "react";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { RoomEnvironment } from "three/addons/environments/RoomEnvironment.js";
import { PieceIcon } from "./piece-icon";
import { createCupHardware } from "./cup-hardware";
import { drawCupFace, fold, outerHeight, printAngle, printStart, printStrip, radius, sheetHeight, sheetWidth } from "@/lib/print-layout";

// All lengths are in centimetres. Angles start at +Z; the handle sits at -X.
const halfHeight = outerHeight / 2;
const faceWidth = 164;
const faceHeight = Math.round(faceWidth * outerHeight / (2 * radius));
const cupViews = [
  { label: "Frente", position: [0, 3.5, 45] },
  { label: "Dorso", position: [0, 3.5, -45] },
  { label: "Manija", position: [-45, 0, 0] },
  { label: "Interior", position: [0, 45, .18] },
  { label: "Base", position: [0, -45, .18] },
] as const;
type CupPosition = readonly [number, number, number];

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

export default function CupViewer({ subscribe, trimmedArtwork = false, collapseLabel = "Volver al editor" }: {
  subscribe: (listener: (canvas: HTMLCanvasElement) => void) => () => void;
  trimmedArtwork?: boolean;
  collapseLabel?: string;
}) {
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
  const sceneAPI = useRef<{ view: (position: CupPosition) => void; setExpanded: (full: boolean) => void; zoom: (factor: number) => void; fit: () => void } | null>(null);
  const [unavailable, setUnavailable] = useState(false);
  const front = useRef<HTMLCanvasElement>(null);
  const back = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    if (!unavailable || !front.current || !back.current) return;
    const faces = [front.current, back.current];
    const contexts = faces.map(face => face.getContext("2d")!);
    return subscribe(artwork => {
      contexts.forEach((context, face) => drawCupFace(artwork, context, face, faceWidth, faceHeight, 0, trimmedArtwork));
    });
  }, [unavailable, subscribe, trimmedArtwork]);

  useEffect(() => {
    const panel = host.current!;
    let renderer: T.WebGLRenderer;
    try { renderer = new T.WebGLRenderer({ antialias: true, alpha: true }); }
    catch {
      queueMicrotask(() => setUnavailable(true));
      return;
    }
    // Drawing-buffer pixels must never contribute to the observed panel size.
    Object.assign(renderer.domElement.style, {
      position: "absolute", inset: "0", width: "100%", height: "100%", display: "block",
    });
    panel.appendChild(renderer.domElement);
    const scene = new T.Scene();
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 200);
    camera.position.set(...cupViews[0].position);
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
    const wrapGeometry = foldedSheet();
    const hardware = createCupHardware(relief);
    scene.add(new T.Mesh(wrapGeometry, ink), hardware.group);
    const bounds = new T.Box3().setFromObject(scene, true);
    const sphere = bounds.getBoundingSphere(new T.Sphere());
    const halfSize = bounds.getSize(new T.Vector3()).multiplyScalar(.5);
    controls.target.copy(sphere.center);
    camera.position.add(sphere.center);
    controls.update();
    const print = document.createElement("canvas");
    const context = print.getContext("2d")!;
    const wrap = new T.CanvasTexture(print);
    wrap.generateMipmaps = false;
    wrap.minFilter = T.LinearFilter;
    wrap.colorSpace = T.SRGBColorSpace;
    ink.map = wrap;
    ink.needsUpdate = true;
    const touch = matchMedia("(pointer: coarse)").matches;
    let visible = false;
    let frameId = 0;
    let source: HTMLCanvasElement | null = null;
    let textureDirty = true;
    function renderNow() {
      if (source && textureDirty) {
        const strip = trimmedArtwork ? { x: 0, width: source.width } : printStrip(source.width);
        if (strip.width && source.height) {
          context.drawImage(source, strip.x, 0, strip.width, source.height, 0, 0, print.width, print.height);
          wrap.needsUpdate = true;
          textureDirty = false;
        }
      }
      renderer.render(scene, camera);
    }
    function render() {
      if (frameId || (!visible && !controls.enableZoom)) return;
      frameId = requestAnimationFrame(() => {
        frameId = 0;
        if (visible || controls.enableZoom) renderNow();
      });
    }
    controls.addEventListener("change", render);
    const visibility = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) render();
    });
    visibility.observe(panel);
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
        const availableHeight = Math.max(h * .55, h - 140);
        camera.top = Math.max(projectedHalfSize(1) * h / availableHeight, projectedHalfSize(0) / (.90 * aspect));
      } else camera.top = sphere.radius * 1.1 / Math.min(1, aspect);
      camera.bottom = -camera.top;
      camera.right = camera.top * aspect;
      camera.left = -camera.right;
      camera.updateProjectionMatrix();
      const density = Math.min(devicePixelRatio, touch && !controls.enableZoom ?
        Math.max(1, Math.min(1.25, Math.sqrt(240_000/(w*h)))) : 2);
      if (renderer.getPixelRatio() !== density) renderer.setPixelRatio(density);
      const viewport = renderer.getSize(new T.Vector2());
      if (viewport.x !== w || viewport.y !== h) renderer.setSize(w, h, false);
      const width = touch && !controls.enableZoom ? 756 : 1080;
      if (print.width !== width) {
        print.width = width;
        print.height = Math.round(width * sheetHeight / sheetWidth);
        textureDirty = true;
      }
      render();
    }
    const resize = new ResizeObserver(frame);
    resize.observe(panel);
    const unsubscribe = subscribe(canvas => {
      source = canvas;
      textureDirty = true;
      render();
    });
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
      view(position) {
        camera.position.set(...position).add(controls.target);
        controls.update();
        camera.zoom = 1;
        frame();
      },
    };
    return () => {
      sceneAPI.current = null;
      unsubscribe();
      resize.disconnect();
      visibility.disconnect();
      cancelAnimationFrame(frameId);
      controls.dispose();
      wrapGeometry.dispose();
      hardware.dispose();
      for (const resource of [ink, relief, wrap, lighting, renderer]) resource.dispose();
      renderer.domElement.remove();
    };
  }, [subscribe, trimmedArtwork]);
  return <section className="cup-viewer" aria-label="Vista 3D del vaso">
    <dialog open ref={stage} className="cup-stage" aria-label="Previsualización del vaso"
      onCancel={event => { event.preventDefault(); changeView(false); }}>
      <div ref={host} hidden={unavailable} className="cup-viewport"
        style={{ position: "relative", width: "100%", contain: "strict", overflow: "hidden" }} />
      {unavailable && <><p>La vista 3D requiere WebGL 2. Vista del frente y dorso:</p>
        <div className="dual-preview">
          <CupFace side="front" canvasRef={front} />
          <CupFace side="back" canvasRef={back} />
        </div>
      </>}
      <button type="button" ref={toggle} className="cup-expand" aria-label={expanded ? collapseLabel : "Ampliar vista del vaso"}
        title={expanded ? collapseLabel : "Ampliar vista del vaso"} onClick={() => changeView(!expanded)}>
        <PieceIcon name={expanded ? "Cerrar" : "Ampliar"} />
      </button>
      {expanded && !unavailable && <div className="cup-zoom">
        <div role="group" aria-label="Ángulos del vaso">
          {cupViews.map(({ label, position }) => <button key={label} type="button"
            onClick={() => sceneAPI.current?.view(position)}>{label}</button>)}
        </div>
        <div role="group" aria-label="Zoom del vaso">
          <button type="button" aria-label="Alejar vaso" onClick={() => sceneAPI.current?.zoom(.8)}>−</button>
          <button type="button" onClick={() => sceneAPI.current?.fit()}>Ajustar</button>
          <button type="button" aria-label="Acercar vaso" onClick={() => sceneAPI.current?.zoom(1.25)}>+</button>
        </div>
      </div>}
    </dialog>
    {!unavailable &&
      <div className="viewer-caption"><p>Arrastrá para girar el vaso.</p></div>}
  </section>;
}

function CupFace({ side, canvasRef }: { side: "front" | "back"; canvasRef: RefObject<HTMLCanvasElement | null> }) {
  const label = side === "front" ? "Frente" : "Dorso";
  return <figure className={`physical-preview ${side}`} aria-label={`Previsualización del ${label.toLowerCase()}`}>
    <div className="cup-hardware">
      <div className="metal-handle" aria-hidden="true" />
      <div className="cup-vessel">
        <canvas ref={canvasRef} className="cup-texture" width={faceWidth} height={faceHeight} aria-hidden="true" />
        <div className="cup-dimples" aria-hidden="true" />
        <div className="cup-gloss" aria-hidden="true" />
      </div>
    </div>
    <figcaption>{label}</figcaption>
  </figure>;
}
