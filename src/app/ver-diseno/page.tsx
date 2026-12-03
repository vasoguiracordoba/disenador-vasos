import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PieceIcon } from "@/components/designer/piece-icon";
import { parsePublicDesignCode } from "@/lib/order-reference";
import { ReadOnlyDesign } from "./read-only-design";

export const metadata: Metadata = {
  title: "Ver diseño | Vaso Güira",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type SearchParams = Promise<{ codigo?: string | string[] }>;

async function DesignResult({ searchParams }: { searchParams: SearchParams }) {
  const { codigo } = await searchParams;
  const lookup = typeof codigo === "string" ? parsePublicDesignCode(codigo) : null;
  if (!lookup) return <ViewMessage error="Ingresá un código de diseño válido, por ejemplo VG-1037." />;
  return <ReadOnlyDesign key={lookup.code} code={lookup.code} />;
}

function ViewMessage({ error }: { error?: string }) {
  return <main className="design-view">
    <Link href="/#design-lookup-title" className="text-link design-view-back"><PieceIcon name="Volver" />Volver al inicio</Link>
    <h1>Vista del diseño</h1>
    <p className="design-view-message" role={error ? "alert" : "status"}>{error || "Cargando diseño…"}</p>
  </main>;
}

export default function DesignViewPage({ searchParams }: { searchParams: SearchParams }) {
  return <Suspense fallback={<ViewMessage />}><DesignResult searchParams={searchParams} /></Suspense>;
}
