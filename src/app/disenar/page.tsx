import { DesignerWorkspace } from "@/components/designer/designer-workspace";
import type { Viewport } from "next";

// Keep the design surface at layout-viewport size when the on-screen keyboard opens.
export const viewport:Viewport = {width:"device-width",initialScale:1,viewportFit:"cover",interactiveWidget:"resizes-visual"};

export default function DesignerPage() { return <DesignerWorkspace />; }
