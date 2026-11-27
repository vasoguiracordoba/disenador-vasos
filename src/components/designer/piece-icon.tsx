const strokes: Record<string,string> = {
  Cuentagotas: "m14 6 4 4M4 19l2-5L17 3a2 2 0 0 1 3 3L9 17l-5 2ZM13 5l6 6",
  Deshacer: "M9 5 3 11l6 6M3 11h10a7 7 0 0 1 7 7",
  Rehacer: "m15 5 6 6-6 6m6-6H11a7 7 0 0 0-7 7",
  Ampliar: "M9 3H3v6m0-6 7 7m5 11h6v-6m0 6-7-7",
  Texto: "M4 7V4h16v3M12 4v16m-4 0h8",
  Imagen: "M12 4H4a1 1 0 0 0-1 1v14a1 1 0 0 0 1 1h15a1 1 0 0 0 1-1v-7M3 17l5-5 4 4 3-3 5 5M8 8h.2M18 2v7m-3.5-3.5h7",
  Agregar: "M12 4v16M4 12h16",
  Mezclar: "M3 6h2c5 0 8 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 4-2 5-4m4-5c1-2 3-3 4-3h3m-3-3 3 3-3 3",
  Detalles: "m12 3 2.6 5.6 6.1.9-4.4 4.3 1 6.1-5.3-2.9-5.4 2.9 1-6.1-4.3-4.3 6.1-.9Z",
  Extraer: "M3 8V3h5m8 0h5v5m0 8v5h-5M8 21H3v-5m4-4 5-4 5 4-5 4Z",
  Editar: "m4 16-1 5 5-1L20 8l-4-4Zm10-10 4 4",
  Eliminar: "M4 6h16M9 6V3h6v3M6 6l1 14h10l1-14M10 10v6m4-6v6",
  Cerrar: "m6 6 12 12M18 6 6 18",
  Mover: "M9 6h.2M15 6h.2M9 12h.2M15 12h.2M9 18h.2M15 18h.2",
  Color: "M12 3C10 6 5 11 5 15a7 7 0 0 0 14 0c0-4-5-9-7-12Zm-3 12a3 3 0 0 0 3 3",
  Orientación: "M4 4v16h16M8 6h11m-3-3 3 3-3 3M8 12h7",
  Curva: "M3 17c3-14 15-14 18 0M2 16h3v3H2Zm17 0h3v3h-3Z",
  Fuente: "M2 19 8 5l6 14M5 14h6m5-2q5-3 5 2v5m0-4q-6-2-5 2t5 0",
  Capa: "m3 8 9-5 9 5-9 5Zm0 5 9 5 9-5M3 17l9 5 9-5",
  Tamaño: "M4 14v6h6m-6 0 7-7m3-9h6v6m0-6-7 7",
  Grosor: "M4 5h16M4 11h16M4 17h16v2H4Z",
  Giro: "M4 10a8 8 0 1 1 1 8M4 4v6h6",
  Duplicar: "M8 8h12v12H8ZM5 16H3V3h13v2",
  Siguiente: "m9 5 7 7-7 7",
  Volver: "m14 5-7 7 7 7",
};

export function PieceIcon({name}:{name:string}) {
  return <svg aria-hidden="true" focusable="false" width="18" height="18" viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth={name==="Mover"?3:1.6} strokeLinecap="round" strokeLinejoin="round">
    <path d={strokes[name]}/>
  </svg>;
}
