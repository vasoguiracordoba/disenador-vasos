import { DesignerWorkspace } from "@/components/designer/designer-workspace";
import { LinkedDesignStart } from "@/components/design-start";
import { Suspense } from "react";
import type { Viewport } from "next";
import Home from "../page";

// Keep the design surface at layout-viewport size when the on-screen keyboard opens.
export const viewport:Viewport = {width:"device-width",initialScale:1,viewportFit:"cover",interactiveWidget:"resizes-visual"};

type SearchParams = Promise<{ nombre?: string | string[]; telefono?: string | string[] }>;

function firstParam(value?: string | string[]) {
  return (Array.isArray(value) ? value[0] : value)?.trim();
}

async function DesignerEntry({ searchParams }: { searchParams: SearchParams }) {
  const { nombre, telefono } = await searchParams;
  const editor = <DesignerWorkspace />;
  if (firstParam(nombre) && firstParam(telefono)) {
    return <LinkedDesignStart landing={<Home />} editor={editor} />;
  }
  return editor;
}

export default function DesignerPage({ searchParams }: { searchParams: SearchParams }) {
  return <Suspense fallback={null}><DesignerEntry searchParams={searchParams} /></Suspense>;
}
