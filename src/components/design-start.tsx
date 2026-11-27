"use client";

import Link from "next/link";
import { useId, useRef } from "react";

export function DesignStart({ label, className }: { label: string; className: string }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();

  return <>
    <button type="button" className={className} aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
      {label}
    </button>
    <dialog ref={dialog} className="design-start-dialog" aria-labelledby={titleId}>
      <header>
        <h2 id={titleId}>¿Cómo querés diseñar tu vaso?</h2>
        <form method="dialog"><button aria-label="Cerrar opciones">×</button></form>
      </header>
      <Link href="/disenar" className="button" onClick={() => dialog.current?.close()}>Diseñar a mano</Link>
      <div className="reference-option">
        <strong>Empezar con una foto de referencia</strong>
        <span>Próximamente</span>
        <p>Usá una foto de la campera, la remera o la bandera del curso, o una imagen generada con IA.</p>
      </div>
    </dialog>
  </>;
}
