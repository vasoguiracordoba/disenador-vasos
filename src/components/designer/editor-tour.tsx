"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";
import { driver, type DriveStep, type Driver } from "driver.js";
import "driver.js/dist/driver.css";

function tourSteps(root: HTMLElement, revising: boolean): DriveStep[] {
  const visibleTarget = (name: string) => [...root.querySelectorAll(`[data-tour-target="${name}"]`)]
    .find(element => element.getClientRects().length > 0);
  const steps: DriveStep[] = [{
    popover: { title: "Diseñá tu vaso", description: "En este recorrido vas a ver cómo armar tu diseño y revisarlo en el vaso." },
  }];
  function add(name: string, title: string, description: string, side?: "top" | "bottom" | "left" | "right") {
    const element = visibleTarget(name);
    if (element) steps.push({ element, popover: { title, description, side } });
  }
  add("presets", "Diseños prearmados", "Elegí un modelo para empezar con una composición que podés personalizar.", "right");
  add("canvas", "Lienzo editable", "Tocá o hacé clic en un texto, imagen o detalle y elegí Editar. Arrastrá la pieza para moverla o usá los tiradores para cambiar su tamaño.");
  add("history", "Deshacer y rehacer", "Volvé al cambio anterior o recuperalo con las flechas.", "bottom");
  add("tools", "Herramientas del diseño", "Agregá texto, subí una imagen, elegí detalles como banderas y ajustá los colores del diseño.", "top");
  add("preview", "Vista 3D en vivo", "Mirá los cambios en el vaso mientras editás. Arrastralo para girarlo y usá el botón de ampliar para verlo en pantalla completa.", "bottom");
  if (revising) add("prepare", "Guardar cambios", "Guardá tus cambios para actualizar el diseño del pedido.", "top");
  else add("prepare", "Preparar diseño", "Cuando termines, completá los datos de contacto y la lista de nombres para enviar tu diseño.", "top");
  return steps;
}

export function EditorTour({ root, ready, revising = false }: { root: RefObject<HTMLElement | null>; ready: boolean; revising?: boolean }) {
  const active = useRef<Driver | null>(null);
  const startedOnOpen = useRef(false);
  const start = useCallback((editor: HTMLElement | null) => {
    if (!editor || active.current) return;
    const steps = tourSteps(editor, revising);
    const tour = driver({
      steps,
      popoverClass: "vaso-editor-tour",
      overlayColor: "#142238",
      overlayOpacity: .55,
      stageRadius: 8,
      animate: !window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      disableActiveInteraction: true,
      overlayClickBehavior: "none",
      showProgress: true,
      progressText: "Paso {{current}} de {{total}}",
      nextBtnText: "Siguiente",
      prevBtnText: "Atrás",
      doneBtnText: "Finalizar",
      closeBtnLabel: "Omitir tour",
      onPopoverRender: ({ closeButton, footer, progress, title }, { state }) => {
        const current = state.activeIndex ?? 0;
        const header = document.createElement("div");
        header.className = "editor-tour-progress";
        const track = document.createElement("div");
        track.className = "editor-tour-track";
        track.setAttribute("aria-hidden", "true");
        steps.forEach((_, index) => {
          const segment = document.createElement("span");
          segment.dataset.step = index === current ? "current" : index < current ? "complete" : "pending";
          track.append(segment);
        });
        progress.setAttribute("aria-live", "polite");
        header.append(progress, track);
        title.before(header);
        closeButton.textContent = "Omitir tour";
        footer.prepend(closeButton);
      },
      onDestroyed: () => {
        active.current = null;
      },
    });
    active.current = tour;
    tour.drive();
  }, [revising]);

  useEffect(() => {
    if (!ready || startedOnOpen.current) return;
    const frame = requestAnimationFrame(() => {
      const editor = root.current;
      if (!editor) return;
      startedOnOpen.current = true;
      start(editor);
    });
    return () => cancelAnimationFrame(frame);
  }, [ready, root, start]);
  useEffect(() => {
    const reopenOnRestore = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      if (ready) start(root.current);
      else startedOnOpen.current = false;
    };
    window.addEventListener("pageshow", reopenOnRestore);
    return () => window.removeEventListener("pageshow", reopenOnRestore);
  }, [ready, root, start]);
  useEffect(() => () => { active.current?.destroy(); }, []);

  return <button type="button" className="editor-tour-trigger" disabled={!ready} onClick={() => start(root.current)}>Ver tour</button>;
}
