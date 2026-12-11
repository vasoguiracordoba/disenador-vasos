"use client";

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import dynamic from "next/dynamic";
import { PieceIcon } from "@/components/designer/piece-icon";
import { PhoneCountryPicker } from "@/components/designer/phone-country-picker";
import { OrderNames, OrderQuantity } from "@/components/designer/order-fields";
import { ProductionAction } from "@/components/production-action";
import { ProductionAdjustments } from "@/components/production-adjustments";
import { ProductionShare } from "@/components/production-share";
import { OrderDesignHistory, retryOrderHistoryCleanup } from "@/components/order-design-history";
import { productionComboLabels, type ProductionCombo } from "@/lib/production-combo";
import { sendOrderPayload } from "@/lib/order-transfer-client";
import cupFront from "../../../public/vaso-frente.png";
import logo from "../../../public/logo-vasoguira.png";
import "./login.css";
import "./dashboard.css";
const Designer = dynamic(() => import("@/components/designer/designer-workspace").then(m => m.DesignerWorkspace), { ssr: false });
import { createPieceId, getNames, hasStudentNamePlacement, isContactComplete, isCupQuantity, minCupQuantity, nameFields, orderNamesDraft, type DesignDraft } from "@/lib/design";
import { adminEmail, canAccessAdmin } from "@/lib/admin-access";
import { orderTemplateSuffix } from "@/lib/order-preview";
import { orderNumber, orderReference, orderUuid, publicDesignHref } from "@/lib/order-reference";
import { contactPhoneFields, defaultPhoneCountry, internationalContactPhone } from "@/lib/contact-phone";
import { canDeleteOrder, canSelectOrderStatus, isProtectedOrder, orderStatuses, orderStatusInfo, orderStatusSearch, privateOrderDraft, type OrderStatus, type StoredOrderStatus } from "@/lib/order-status";
import { customerCanEditStatus, customerEditApi } from "@/lib/order-edit";
import { decodeOrderLayers, orderLayerIds, orderLayerPath } from "@/lib/order-layers";
import { composeReconstructedDraft } from "@/lib/reference-design";
import { readDraftImages, type StoredImage } from "@/lib/image-processing/draft-images";

const FlatPreview = dynamic(() => import("@/components/designer/design-canvas").then(m => m.TemplatePreview), {
  ssr: false,
  loading: () => <p role="status">Cargando plantilla…</p>,
});
const noPreviewImages: Record<string, string> = {};

const orderActivities = {
  new: { label: "Nuevo", icon: "Solicitado", filter: "Nuevos recientes" },
  customer_edit: { label: "Editado por el cliente", icon: "Editar", filter: "Editados recientes" },
} as const;
type OrderActivity = keyof typeof orderActivities;
type Order = { id: string; order_number: number; tracking_code: string; created_at: string; updated_at: string; customer_name: string; phone: string; status: StoredOrderStatus; unread_activity: OrderActivity | null };
type Detail = Order & {
  activity_revision: string | null;
  design: DesignDraft; image_path: string; image_reference: string; deletion_pending: boolean;
  cup_quantity: number; production_folder_id: string | null; production_file_id: string | null; production_combo: ProductionCombo | null;
};
type ArtworkLoad = { order: Detail; error: string } | { order: Detail; draft: DesignDraft; assets: Record<string, StoredImage>; flattened?: boolean };
type DeleteOrder = Pick<Order, "id" | "order_number" | "updated_at">;
type DeleteSelection = { kind: "single" | "bulk"; orders: DeleteOrder[] };
const detailTabs = [
  { id: "diseno", label: "Diseño", icon: "Capa" },
  { id: "pedido", label: "Datos del pedido", icon: "Solicitado" },
] as const;
type DetailTab = (typeof detailTabs)[number]["id"];
const columns = "id,order_number,tracking_code,created_at,updated_at,customer_name,phone,status,unread_activity";
const detailColumns = `${columns},activity_revision,design,image_path,image_reference,deletion_pending,cup_quantity,production_folder_id,production_file_id,production_combo` as const;
const pageSize = 10;
const initialFilters = { search: "", status: "", activity: "", from: "", to: "" };
type PageWindow = {
  filters: typeof initialFilters;
  revision: number;
  request: number;
  start: number;
  total: number;
  rows: Order[];
};
const dateFormatter = new Intl.DateTimeFormat("es-AR", {
  dateStyle: "medium", timeStyle: "short", timeZone: "America/Argentina/Buenos_Aires",
});
const escapePattern = (value: string) => value.replace(/[\\%_]/g, "\\$&");
const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
let adminClient: SupabaseClient | null = null;
const orderAfterLogin = "vasoguira:admin:order-after-login";
const editAfterLogin = "vasoguira:admin:edit-after-login";
const orderUpdates = "vasoguira:admin:order-updates";

type ActionAlert = { kind: "loading" | "success" | "warning" | "error"; message: string };
const alertIcons = { success: "Confirmado", warning: "Advertencia", error: "Error" } as const;
const deleteFailure = "No pudimos completar la eliminación. Volvé a intentarlo.";

function OrderStatusBadge({ status }: { status: StoredOrderStatus }) {
  const { value, label, icon } = orderStatusInfo(status);
  return <span className="orders-state" data-state={value}><PieceIcon name={icon} />{label}</span>;
}

async function deleteOrder(order: DeleteOrder, token: string) {
  try {
    const response = await fetch(`/api/admin/designs/${order.id}`, {
      method: "DELETE",
      headers: { "Content-Type": "application/json", Authorization: "Bearer " + token },
      body: JSON.stringify({ updatedAt: order.updated_at }),
    });
    if (response.status === 204) return null;
    const failure = await response.json().catch(() => null);
    return {
      pending: failure?.pending === true,
      warning: failure?.pending === true || response.status === 409,
      message: failure?.message ?? deleteFailure,
    };
  } catch {
    return { pending: false, warning: false, message: deleteFailure };
  }
}

function AdminActionAlert({ alert, dismiss }: { alert: ActionAlert | null; dismiss: (alert: null) => void }) {
  useEffect(() => {
    if (alert?.kind !== "success") return;
    const timer = window.setTimeout(() => dismiss(null), 6000);
    return () => window.clearTimeout(timer);
  }, [alert, dismiss]);

  if (!alert) return null;
  const loading = alert.kind === "loading";
  return <div className="orders-action-alert" data-kind={alert.kind}>
    {alert.kind === "loading" ? <span className="orders-action-spinner" aria-hidden="true" /> : <PieceIcon name={alertIcons[alert.kind]} />}
    <p role={loading || alert.kind === "success" ? "status" : "alert"}>{alert.message}</p>
    {!loading && <button type="button" aria-label="Cerrar aviso" onClick={() => dismiss(null)}><PieceIcon name="Cerrar" /></button>}
  </div>;
}

export default function AdminPage() {
  const [db] = useState<SupabaseClient | null>(() => {
    if (typeof window === "undefined" || !supabaseUrl || !supabaseKey) return null;
    adminClient ??= createClient(supabaseUrl, supabaseKey, { auth: { flowType: "pkce" } });
    return adminClient;
  });
  const [editing, setEditing] = useState(false);
  const [team, setTeam] = useState(false);
  const [error, setError] = useState(supabaseUrl && supabaseKey ? "" : "Falta la configuración de Supabase.");
  const [actionAlert, setActionAlert] = useState<ActionAlert | null>(null);
  const [orders, setOrders] = useState<Order[]>([]);
  const [checkedOrders, setCheckedOrders] = useState<Set<string>>(() => new Set());
  const [filters, setFilters] = useState(initialFilters);
  const [total, setTotal] = useState(0);
  const [listError, setListError] = useState("");
  const [listLoading, setListLoading] = useState(true);
  const [refreshingList, setRefreshingList] = useState(false);
  const [listRequest, setListRequest] = useState(0);
  const [filterError, setFilterError] = useState("");
  const [page, setPage] = useState(0);
  const pageWindow = useRef<PageWindow | null>(null);
  const [selected, setSelected] = useState("");
  const [detail, setDetail] = useState<Detail | null>(null);
  const [pendingStatus, setPendingStatus] = useState<OrderStatus | null>(null);
  const [detailTab, setDetailTab] = useState<DetailTab>("diseno");
  const [nameEntry, setNameEntry] = useState("");
  const [quantityEntry, setQuantityEntry] = useState(String(minCupQuantity));
  const [phoneFields, setPhoneFields] = useState(() => contactPhoneFields(""));
  const detailId = detail?.id;
  const detailDirty = useRef(false);
  const updates = useRef<BroadcastChannel | null>(null);
  const detailRef = useRef<HTMLDialogElement>(null);
  const detailScrollRef = useRef<HTMLDivElement>(null);
  const editDesignLink = useRef<HTMLAnchorElement>(null);
  const listRef = useRef<HTMLElement>(null);
  const filtersRef = useRef<HTMLFormElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const selectedRow = useRef<HTMLButtonElement>(null);
  const [detailPickerOpen, setDetailPickerOpen] = useState(false);
  const [previewImage, setPreviewImage] = useState<{ url: string; blob: Blob } | null>(null);
  const imageUrl = previewImage?.url;
  const [previewFailed, setPreviewFailed] = useState(false);
  const [editArtwork, setEditArtwork] = useState<ArtworkLoad>();
  const [revision, setRevision] = useState(0);
  const [productionShareRevision, setProductionShareRevision] = useState(0);
  const [busy, setBusy] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteSelection, setDeleteSelection] = useState<DeleteSelection | null>(null);
  const [deleteAlert, setDeleteAlert] = useState<ActionAlert | null>(null);
  const deleteDialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!db) return;
    let active = true;
    let check = 0;
    const { data } = db.auth.onAuthStateChange((event, session) => {
      const current = ++check;
      if (event === "INITIAL_SESSION") {
        const params = new URLSearchParams(window.location.search);
        const order = params.get("id") ?? sessionStorage.getItem(orderAfterLogin) ?? "";
        const edit = Boolean(order) && (params.get("editar") === "1" || sessionStorage.getItem(editAfterLogin) === "1");
        setSelected(order);
        setEditing(edit);
        if (order && (!params.has("id") || (edit && !params.has("editar")))) {
          const url = new URL(window.location.href);
          url.searchParams.set("id", order);
          if (edit) url.searchParams.set("editar", "1");
          window.history.replaceState(null, "", url);
        }
        sessionStorage.removeItem(orderAfterLogin);
        sessionStorage.removeItem(editAfterLogin);
        if (params.has("error") || params.has("error_code")) {
          setError("No pudimos completar el acceso con Google. Volvé a intentarlo.");
        }
        if (params.has("drive")) {
          const connected = params.get("drive") === "conectado";
          setActionAlert({
            kind: connected ? "success" : "error", message: connected
              ? "Google Drive conectado. Abrí Google Drive para comprobar la carpeta de destino."
              : "No pudimos conectar Google Drive. Volvé a intentarlo desde el panel."
          });
          const url = new URL(window.location.href);
          url.searchParams.delete("drive");
          window.history.replaceState(null, "", url);
        }
      }
      if (!session) {
        pageWindow.current = null;
        setCheckedOrders(new Set());
        setRefreshingList(false);
        setListLoading(true);
        setTeam(false);
        return;
      }
      setTimeout(async () => {
        if (!active || current !== check) return;
        const result = await db.auth.getClaims(session.access_token);
        if (!active || current !== check) return;
        const authorized = !result.error && canAccessAdmin(result.data?.claims);
        setTeam(authorized);
        if (!authorized) {
          setError("El acceso está reservado a " + adminEmail + ".");
          await db.auth.signOut({ scope: "local" });
        }
      }, 0);
    });
    return () => { active = false; data.subscription.unsubscribe(); };
  }, [db]);
  useEffect(() => {
    if (!db || !team || editing) return;
    const abort = new AbortController();
    const offset = page * pageSize;
    const cached = pageWindow.current;
    const hasCurrent = cached && cached.filters === filters && cached.revision === revision &&
      cached.request === listRequest && offset >= cached.start && offset < cached.start + cached.rows.length;
    const start = hasCurrent ? offset + pageSize : offset;
    if (hasCurrent && start >= cached.total) return;

    let select = db.from("design_orders").select(columns, hasCurrent ? {} : { count: "exact" })
      .order("updated_at", { ascending: false }).order("id", { ascending: false })
      .range(start, start + (hasCurrent ? pageSize : 2 * pageSize) - 1)
      .abortSignal(abort.signal);
    const query = filters.search;
    const searchedStatus = orderStatusSearch(query);
    if (query && !searchedStatus) {
      const number = orderNumber(query);
      if (orderUuid.test(query)) select = select.eq("id", query);
      else if (number !== undefined && /^VG-/i.test(query)) select = select.eq("order_number", number);
      else if (/^VG-[a-f0-9]*$/i.test(query)) select = select.ilike("tracking_code", query + "%");
      else if (number !== undefined) select = select.or(`order_number.eq.${number},phone.ilike.%${query}%`);
      else if (/^[+\d\s()-]+$/.test(query) && /\d/.test(query)) select = select.ilike("phone", "%" + query.replace(/\D/g, "") + "%");
      else select = select.ilike("customer_name", "%" + escapePattern(query) + "%");
    }
    for (const status of new Set([searchedStatus, filters.status])) {
      if (status === "en_revision") select = select.in("status", [status, privateOrderDraft]);
      else if (status) select = select.eq("status", status);
    }
    if (filters.activity) select = select.eq("unread_activity", filters.activity);
    if (filters.from) select = select.gte("created_at", filters.from + "T00:00:00-03:00");
    if (filters.to) {
      const nextDay = new Date(filters.to + "T00:00:00-03:00");
      nextDay.setUTCDate(nextDay.getUTCDate() + 1);
      select = select.lt("created_at", nextDay.toISOString());
    }
    void select.then(({ data, error, count }) => {
      if (abort.signal.aborted) return;
      if (hasCurrent) {
        if (!error) {
          const currentRows = cached.rows.slice(offset - cached.start, offset - cached.start + pageSize);
          pageWindow.current = { ...cached, start: offset, rows: [...currentRows, ...(data ?? [])] };
        }
        return;
      }
      if (page > 0 && (error?.code === "PGRST103" || (!error && count !== null && offset >= count))) {
        setPage(Math.max(0, Math.ceil((count ?? 0) / pageSize) - 1));
        return;
      }
      if (error) {
        setTotal(0);
        setOrders([]);
        setListError("No pudimos cargar los diseños.");
      } else {
        const rows = data ?? [];
        const total = count ?? rows.length;
        pageWindow.current = { filters, revision, request: listRequest, start, total, rows };
        setTotal(total);
        setOrders(rows.slice(0, pageSize));
        setListError("");
      }
      setListLoading(false);
      setRefreshingList(false);
    });
    return () => abort.abort();
  }, [db, team, editing, page, filters, revision, listRequest]);
  useEffect(() => {
    if (!team || typeof BroadcastChannel === "undefined") return;
    const channel = new BroadcastChannel(orderUpdates);
    updates.current = channel;
    channel.onmessage = ({ data }) => {
      if (editing || (typeof data !== "string" && !Array.isArray(data))) return;
      const ids = Array.isArray(data) ? data : [data];
      setListLoading(true);
      if (ids.includes(detailId) && !detailDirty.current) {
        setPreviewFailed(false);
        setProductionShareRevision(value => value + 1);
        setRevision(n => n + 1);
      } else {
        setListRequest(n => n + 1);
      }
    };
    return () => { channel.close(); updates.current = null; };
  }, [team, detailId, editing]);
  useEffect(() => {
    if (!db || !team || !selected) return;
    let active = true;
    let objectUrl = "";
    const abort = new AbortController();
    async function load(client: SupabaseClient) {
      const query = client.from("design_orders").select(detailColumns);
      const number = orderNumber(selected);
      const lookup = number !== undefined ? query.eq("order_number", number) :
        orderUuid.test(selected) ? query.eq("id", selected) : query.eq("tracking_code", selected.toUpperCase());
      const { data, error } = await lookup.single();
      if (!active) return;
      if (error || !data) { setDetail(null); setError("No se encontró ese diseño."); return; }
      setDetail(data as Detail);
      setPendingStatus(null);
      setQuantityEntry(String(data.cup_quantity ?? minCupQuantity));
      setPhoneFields(contactPhoneFields(data.phone, data.design.customerPhoneCountry));
      detailDirty.current = false;
      setPreviewImage(null);
      if (!editing && data.unread_activity && data.activity_revision) {
        void client.auth.getSession().then(async ({ data: { session } }) => {
          if (!session) return;
          const response = await fetch(`/api/admin/designs/${data.id}`, {
            method: "PATCH",
            headers: { Authorization: "Bearer " + session.access_token, "Content-Type": "application/json" },
            body: JSON.stringify({ activityRevision: data.activity_revision }),
          });
          if (!response.ok) throw new Error("No se pudo marcar la novedad como leída.");
          setListRequest(n => n + 1);
        }).catch(() => {
          if (active) setActionAlert({ kind: "error", message: "No pudimos marcar la novedad como leída. Volvé a abrir el detalle para reintentar." });
        });
      }
      if (editing || data.deletion_pending || !data.image_path.endsWith(orderTemplateSuffix)) return;
      try {
        const { data: session } = await client.auth.getSession();
        if (!session.session) throw new Error("missing session");
        const response = await fetch(data.image_reference, {
          headers: { Authorization: "Bearer " + session.session.access_token }, signal: abort.signal,
        });
        if (!response.ok) throw new Error("preview unavailable");
        const image = await response.blob();
        if (active) {
          objectUrl = URL.createObjectURL(image);
          setPreviewImage({ url: objectUrl, blob: image });
        }
      } catch {
        if (active) setPreviewFailed(true);
      }
    }
    void load(db);
    return () => { active = false; abort.abort(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [db, team, editing, selected, revision]);
  useEffect(() => {
    if (!db || !team || !editing || !detail || detail.deletion_pending || isProtectedOrder(detail.status) || !orderLayerIds(detail.design).length) return;
    const abort = new AbortController();
    const order = detail;
    async function loadArtwork(client: SupabaseClient) {
      try {
        const { data } = await client.auth.getSession();
        if (!data.session) throw new Error();
        const bundled = Boolean(orderLayerPath(order.image_path));
        if (!bundled) {
          const ids = orderLayerIds(order.design);
          const local = await readDraftImages().catch(() => ({} as Record<string, StoredImage>));
          if (abort.signal.aborted) return;
          if (ids.every(id => Object.hasOwn(local, id))) {
            const assets = Object.fromEntries(ids.map(id => [id, local[id]]));
            setEditArtwork({ order, draft: order.design, assets });
            return;
          }
        }
        const response = await fetch(`/api/admin/designs/${order.id}/image${bundled ? "?layers=1" : ""}`, {
          headers: { Authorization: "Bearer " + data.session.access_token }, signal: abort.signal,
        });
        if (!response.ok) throw new Error();
        if (bundled) {
          const assets = decodeOrderLayers(order.design, await response.json());
          if (!abort.signal.aborted) setEditArtwork({ order, draft: order.design, assets });
        } else {
          const blob = await response.blob();
          if (!order.image_path.endsWith(orderTemplateSuffix)) throw new Error();
          const asset = createPieceId();
          const { pieces } = composeReconstructedDraft(asset, order.design.cupColor);
          if (!abort.signal.aborted) setEditArtwork({
            order, draft: { ...order.design, startMode: "reference", pieces, details: [] },
            assets: { [asset]: { blob } }, flattened: true
          });
        }
      } catch {
        if (!abort.signal.aborted) setEditArtwork({ order, error: "No pudimos recuperar las imágenes de este pedido. Volvé al pedido y reintentá." });
      }
    }
    void loadArtwork(db);
    return () => abort.abort();
  }, [db, detail, editing, team]);
  useEffect(() => {
    if (resultsRef.current) resultsRef.current.scrollTop = 0;
  }, [page, filters]);
  useEffect(() => {
    const dialog = detailRef.current;
    if (!dialog) return;
    if (!selected || !team || editing) {
      if (dialog.open) dialog.close();
      return;
    }
    if (!dialog.open) dialog.showModal();
    if (detailScrollRef.current) detailScrollRef.current.scrollTop = 0;
  }, [selected, team, editing]);

  function showDetailPicker(open: boolean) {
    setDetailPickerOpen(open);
    const dialog = detailRef.current;
    if (!dialog) return;
    if (open && dialog.open) dialog.close();
    if (!open && !dialog.open) dialog.showModal();
  }

  function selectOrder(id: string) {
    detailDirty.current = false;
    setDetailTab("diseno");
    setPendingStatus(null);
    setNameEntry("");
    setDetail(null); setPreviewImage(null); setPreviewFailed(false);
    setSelected(id); setError("");
    const url = new URL(window.location.href);
    if (id) url.searchParams.set("id", id);
    else url.searchParams.delete("id");
    window.history.replaceState(null, "", url);
    if (!id) requestAnimationFrame(() => {
      const row = selectedRow.current;
      if (row?.isConnected && !row.disabled) row.focus({ preventScroll: true });
      else listRef.current?.focus({ preventScroll: true });
    });
  }
  function applyFilters(next: typeof initialFilters) {
    setCheckedOrders(new Set());
    setRefreshingList(false);
    setFilterError(""); setListLoading(true); setPage(0); setFilters(next);
  }
  function goToPage(next: number) {
    setCheckedOrders(new Set());
    const cached = pageWindow.current;
    const offset = next * pageSize;
    const cachedIndex = cached ? offset - cached.start : -1;
    if (cached && cachedIndex >= 0 && cachedIndex < cached.rows.length) {
      const rows = cached.rows.slice(cachedIndex, cachedIndex + pageSize);
      setOrders(rows);
      pageWindow.current = { ...cached, start: offset, rows };
    } else {
      setListLoading(true);
    }
    setPage(next);
  }
  function confirmDeletion(selection: DeleteSelection) {
    setActionAlert(null);
    setDeleteAlert(null);
    setDeleteSelection(selection);
    deleteDialog.current?.showModal();
  }
  async function removeDesigns() {
    if (!db || !deleteSelection || busy || deleting) return;
    const { kind, orders: targets } = deleteSelection;
    const bulk = kind === "bulk";
    setDeleting(true);
    setDeleteAlert({ kind: "loading", message: bulk ? "Eliminando los diseños seleccionados…" : "Eliminando el diseño…" });
    try {
      const { data } = await db.auth.getSession();
      if (!data.session) {
        setDeleteAlert({ kind: "error", message: "Volvé a iniciar sesión para eliminar los pedidos." });
        return;
      }
      const removed = new Set<string>();
      const pending = new Set<string>();
      let firstFailure: Awaited<ReturnType<typeof deleteOrder>> = null;
      for (const target of targets) {
        const failure = await deleteOrder(target, data.session.access_token);
        if (!failure) {
          removed.add(target.id);
          continue;
        }
        firstFailure ??= failure;
        if (failure.pending) pending.add(target.id);
      }
      if (pending.size) setDetail(current => current && pending.has(current.id) ? { ...current, deletion_pending: true } : current);
      if (!bulk && firstFailure) {
        setDeleteAlert({ kind: firstFailure.warning ? "warning" : "error", message: firstFailure.message });
        return;
      }

      deleteDialog.current?.close();
      if (!bulk || targets.some(target => removed.has(target.id) &&
        (target.id === detailId || selected === orderReference(target.order_number)))) {
        selectedRow.current = null;
        selectOrder("");
      }
      if (removed.size) {
        setOrders(rows => rows.filter(order => !removed.has(order.id)));
        setCheckedOrders(ids => new Set([...ids].filter(id => !removed.has(id))));
      }
      if (firstFailure) {
        const unsuccessful = targets.length - removed.size;
        const result = removed.size === 1 ? "Se eliminó 1 diseño." : `Se eliminaron ${removed.size} diseños.`;
        setActionAlert({
          kind: removed.size || firstFailure.warning ? "warning" : "error",
          message: removed.size
            ? `${result} Sin eliminar: ${unsuccessful}. ${firstFailure.message}`
            : `No se pudo completar el borrado de la selección. ${firstFailure.message}`,
        });
      } else {
        setActionAlert({
          kind: "success",
          message: targets.length === 1 ? `Diseño ${orderReference(targets[0].order_number)} eliminado.` : `Se eliminaron ${removed.size} diseños.`,
        });
      }
      setListLoading(true);
      setListRequest(current => current + 1);
      if (removed.size || pending.size) updates.current?.postMessage([...removed, ...pending]);
    } catch {
      setDeleteAlert({ kind: "error", message: deleteFailure });
    } finally {
      setDeleting(false);
    }
  }
  async function save(statusOnly = false) {
    if (!db || !detail || busy || detail.deletion_pending || detail.status === "completado") return;
    if (pendingStatus && !canSelectOrderStatus(detail.status, pendingStatus)) return;
    if (statusOnly ? detail.status !== "en_produccion" || pendingStatus !== "completado" : isProtectedOrder(detail.status)) return;
    const changes: { status: StoredOrderStatus; design?: DesignDraft; customer_name?: string; phone?: string } = {
      status: pendingStatus ?? detail.status,
    };
    if (!statusOnly) {
      const cupQuantity = Number(quantityEntry);
      if (!isCupQuantity(cupQuantity, orderNames.count)) return;
      const phone = internationalContactPhone(phoneFields.number, phoneFields.country);
      if (!phone) {
        openDetailTab("pedido");
        setActionAlert({ kind: "warning", message: "Revisá el país y el número de WhatsApp." });
        return;
      }
      const design = {
        ...detail.design, ...(hasNamePlacement ? { names: orderNames.submitted, nameDetails: orderNames.nameDetails } : {}),
        cupQuantity, customerName: detail.customer_name.trim(), customerPhone: phone, customerPhoneCountry: phoneFields.country,
      };
      if (!isContactComplete(design) || orderNames.invalid) {
        openDetailTab("pedido");
        setActionAlert({ kind: "warning", message: "Revisá el contacto y la lista de nombres." });
        return;
      }
      Object.assign(changes, { design, customer_name: design.customerName, phone: design.customerPhone });
    }
    setBusy(true);
    setActionAlert({ kind: "loading", message: statusOnly ? "Guardando el estado…" : "Guardando los cambios del pedido…" });
    try {
      const { data, error } = await db.from("design_orders").update(changes).eq("id", detail.id)
        .eq("status", detail.status).eq("updated_at", detail.updated_at).select("id,status,updated_at").single();
      if (error?.message.startsWith("Terminá de guardar el ajuste")) {
        openDetailTab("pedido");
        setActionAlert({ kind: "warning", message: error.message });
        return;
      }
      if (error || !data) throw new Error("order update failed");
      setDetail({ ...detail, ...changes, status: data.status, updated_at: data.updated_at });
      setPendingStatus(null);
      setNameEntry("");
      const cleaned = !isProtectedOrder(data.status) || await retryOrderHistoryCleanup(db, detail.id).catch(() => false);
      setActionAlert(cleaned ? { kind: "success", message: statusOnly ? "Estado actualizado." : "Cambios guardados." }
        : { kind: "warning", message: "Estado actualizado. Quedó pendiente limpiar las versiones anteriores." });
      setListLoading(true); setPreviewFailed(false); setRevision(n => n + 1);
      updates.current?.postMessage(detail.id);
    } catch {
      setActionAlert({ kind: "error", message: "No pudimos guardar los cambios. Volvé a intentarlo." });
    } finally {
      setBusy(false);
    }
  }
  async function copyDesignLink(href: string, privateCode?: string) {
    try {
      const url = new URL(href, window.location.origin);
      if (privateCode) {
        setBusy(true);
        setActionAlert({ kind: "loading", message: "Preparando el enlace privado…" });
        const session = await db?.auth.getSession();
        const token = session?.data.session?.access_token;
        if (!token) throw new Error();
        const response = await fetch(customerEditApi(privateCode), { method: "POST", headers: { Authorization: "Bearer " + token } });
        if (!response.ok) throw new Error("El pedido ya no está disponible para edición o no pudimos generar el enlace.");
        const { key } = await response.json();
        if (typeof key !== "string") throw new Error();
        url.hash = "editar=" + encodeURIComponent(key);
      }
      await navigator.clipboard.writeText(url.href);
      setActionAlert({ kind: "success", message: privateCode ? "Enlace privado copiado. Compartilo solo con quien pueda editar el diseño." : "Enlace del diseño copiado." });
    } catch (error) {
      setActionAlert({
        kind: "error", message: error instanceof Error && error.message.startsWith("El pedido") ? error.message :
          "No pudimos copiar el enlace. Revisá el permiso del portapapeles y volvé a intentarlo."
      });
    } finally {
      if (privateCode) setBusy(false);
    }
  }
  async function signInWithGoogle() {
    if (!db || !supabaseUrl || !supabaseKey || busy) return;
    setBusy(true);
    setError("");
    try {
      const response = await fetch(new URL("/auth/v1/settings", supabaseUrl), { headers: { apikey: supabaseKey } });
      if (!response.ok) throw new Error("auth settings unavailable");
      const settings = await response.json();
      if (settings.external?.google !== true) {
        setError("El acceso con Google todavía no está configurado.");
        setBusy(false);
        return;
      }
      const params = new URLSearchParams(window.location.search);
      const order = params.get("id");
      if (order) sessionStorage.setItem(orderAfterLogin, order);
      if (order && params.get("editar") === "1") sessionStorage.setItem(editAfterLogin, "1");
      const { error } = await db.auth.signInWithOAuth({
        provider: "google",
        options: {
          redirectTo: new URL("/admin", window.location.origin).href,
          queryParams: { login_hint: adminEmail, prompt: "select_account" },
        },
      });
      if (error) throw error;
    } catch {
      setError("No pudimos abrir el acceso con Google. Volvé a intentarlo.");
      setBusy(false);
    }
  }
  const pageCount = Math.max(1, Math.ceil(total / pageSize));
  const hasFilters = Object.values(filters).some(Boolean);
  const loadingListMessage = refreshingList ? "Actualizando la lista…" : hasFilters ? "Buscando diseños…" : "Cargando diseños…";
  const deletableOrders = orders.filter(order => canDeleteOrder(order.status));
  const bulkOrders = deletableOrders.filter(order => checkedOrders.has(order.id));
  const allVisibleChecked = deletableOrders.length > 0 && bulkOrders.length === deletableOrders.length;
  const someVisibleChecked = bulkOrders.length > 0 && !allVisibleChecked;
  const bulkTargets = deleteSelection?.kind === "bulk" ? deleteSelection.orders : null;
  function returnToOrder() {
    const url = new URL(window.location.href);
    url.searchParams.delete("editar");
    window.history.replaceState(null, "", url);
    setEditing(false);
  }
  const hasStoredTemplate = detail?.image_path.endsWith(orderTemplateSuffix);
  const protectedOrder = Boolean(detail && isProtectedOrder(detail.status));
  const canEdit = detail && !detail.deletion_pending && !protectedOrder;
  const artwork = editArtwork && editArtwork.order === detail ? editArtwork : undefined;
  const canLoadEditor = detail && (!orderLayerIds(detail.design).length || (artwork && "draft" in artwork));
  const detailStatus = detail ? orderStatusInfo(pendingStatus ?? detail.status) : null;
  const publicViewHref = detail && !detail.deletion_pending && detail.status !== privateOrderDraft
    ? publicDesignHref(orderReference(detail.order_number)) : null;
  const canProduce = Boolean(detail && db && customerCanEditStatus(detail.status));
  function openDetailTab(tab: DetailTab) {
    if (tab === detailTab) return;
    setDetailTab(tab);
    detailScrollRef.current?.scrollTo({ top: 0 });
  }
  const statusDisabled = busy || Boolean(detail?.deletion_pending) || detail?.status === "completado";
  const writeDisabled = statusDisabled || protectedOrder;
  const hasNamePlacement = Boolean(detail && hasStudentNamePlacement(detail.design));
  const orderNames = orderNamesDraft(getNames(detail?.design.names ?? ""), hasNamePlacement ? nameEntry : "", detail?.design.nameDetails);
  const floatingAlert = <AdminActionAlert alert={actionAlert} dismiss={setActionAlert} />;
  if (team && editing && detail && canEdit && canLoadEditor && db) return <>
    <Designer teamEdit={{
      draft: artwork && "draft" in artwork ? artwork.draft : detail.design,
      assets: artwork && "draft" in artwork ? artwork.assets : undefined,
      flattened: Boolean(artwork && "flattened" in artwork && artwork.flattened),
      code: orderReference(detail.order_number), cancel: () => { setActionAlert(null); returnToOrder(); },
      onSaveError: message => setActionAlert({ kind: "error", message }),
      save: async (draft, image, layers) => {
        setActionAlert({ kind: "loading", message: "Guardando la edición del diseño…" });
        const { data } = await db.auth.getSession();
        const response = await sendOrderPayload("/api/designs", {
          method: "PATCH", headers: { "content-type": "application/json", Authorization: "Bearer " + data.session?.access_token },
          body: JSON.stringify({ id: detail.id, previous: detail.image_path, updatedAt: detail.updated_at, draft, image, imageKind: "template", layers })
        });
        if (!response.ok) throw new Error((await response.json().catch(() => null))?.message ?? "No pudimos guardar el diseño.");
        updates.current?.postMessage(detail.id);
        returnToOrder();
        setListLoading(true); setPreviewFailed(false); setRevision(n => n + 1);
        setActionAlert({ kind: "success", message: "Diseño actualizado." });
      }
    }} />
    {floatingAlert}
  </>;
  if (!team) return (
    <main className="admin-login">
      <header className="admin-login-header">
        <Link href="/" aria-label="Vaso Güira, inicio">
          <Image src={logo} alt="" sizes="128px" preload />
        </Link>
        <Link href="/" className="admin-login-back"><PieceIcon name="Volver" /> Volver al inicio</Link>
      </header>
      <div className="admin-login-layout">
        <div className="admin-login-product" aria-hidden="true">
          <Image src={cupFront} alt="" sizes="(max-width: 760px) 1px, 490px" />
        </div>
        <section className="admin-login-panel" aria-labelledby="team-login-title">
          <h1 id="team-login-title">Acceso del equipo</h1>
          <p className="admin-login-lead">Iniciá sesión con la cuenta de Google del equipo para gestionar los pedidos.</p>
          <div className="admin-login-form" aria-busy={busy}>
            {error && <p className="admin-login-error" role="alert"><PieceIcon name="Advertencia" />{error}</p>}
            <button type="button" className="admin-login-submit" disabled={!supabaseUrl || !supabaseKey || busy} onClick={signInWithGoogle}>
              <Image src="/google-sign-in-g.png" alt="" width={200} height={204} unoptimized />
              {busy ? "Abriendo Google…" : "Continuar con Google"}
            </button>
          </div>
        </section>
      </div>
    </main>
  );
  if (editing) return (
    <main className="orders-admin">
      <div className="orders-frame orders-content">
        <h1>Editar pedido</h1>
        {error || (artwork && "error" in artwork) ? <p role="alert">{error || (artwork && "error" in artwork && artwork.error)}</p> :
          detail?.deletion_pending ? <p>Este pedido está pendiente de eliminación.</p> :
            protectedOrder ? <p>Este pedido está en producción o completado. El diseño está en modo de solo lectura.</p> :
            <p role="status">{detail ? "Cargando imágenes del diseño…" : "Cargando pedido…"}</p>}
        {(error || detail) && <button className="orders-button" type="button" onClick={returnToOrder}><PieceIcon name="Volver" />Volver al pedido</button>}
      </div>
    </main>
  );
  return (
    <main className="orders-admin">
      <header className="orders-header" inert={detailPickerOpen}>
        <div className="orders-frame orders-header-inner">
          <Link href="/" aria-label="Vaso Güira, inicio"><Image src={logo} alt="" sizes="106px" /></Link>
          <div className="orders-header-actions">
            {db && <ProductionAction db={db} disabled={busy || deleting} />}
            <button type="button" className="orders-button orders-signout" disabled={busy} onClick={async () => {
              const result = await db?.auth.signOut();
              if (result?.error) { setActionAlert({ kind: "error", message: "No pudimos cerrar la sesión. Volvé a intentarlo." }); return; }
              setOrders([]); setDetail(null); setPreviewImage(null); setListLoading(true); setError(""); setActionAlert(null);
            }}><PieceIcon name="Salir" />Cerrar sesión</button>
          </div>
        </div>
      </header>
      <div className="orders-frame orders-content" inert={detailPickerOpen}>
        <div className="orders-content-header">
          <div className="orders-list-heading">
            <h1>Diseños recibidos</h1>
            <button type="button" className="orders-button orders-refresh" disabled={listLoading || busy || deleting} onClick={() => {
              filtersRef.current?.reset();
              setRefreshingList(true);
            }}>
              {refreshingList ? <span className="orders-action-spinner" aria-hidden="true" /> : <PieceIcon name="Actualizar" />}
              {refreshingList ? "Actualizando…" : "Actualizar lista"}
            </button>
          </div>
        </div>
        {!selected && error && <p className="orders-feedback orders-page-feedback" role="alert"><PieceIcon name="Advertencia" />{error}</p>}
        <div className="orders-workspace">
          <section ref={listRef} tabIndex={-1} className="orders-list-panel" aria-label="Listado de diseños">
            <form ref={filtersRef} className="orders-filters" onSubmit={e => {
              e.preventDefault();
              const data = new FormData(e.currentTarget);
              const from = String(data.get("from"));
              const to = String(data.get("to"));
              if (from && to && from > to) { setFilterError("La fecha «Hasta» debe ser igual o posterior a «Desde»."); return; }
              applyFilters({ search: String(data.get("search")).trim(), status: String(data.get("status")),
                activity: String(data.get("activity")), from, to });
            }} onReset={() => applyFilters({ ...initialFilters })}>
              <label className="orders-search">
                Buscar diseño
                <span className="orders-search-input"><PieceIcon name="Buscar" /><input name="search" type="search" placeholder="Código, nombre o teléfono" maxLength={100} /></span>
              </label>
              <label>
                Estado
                <select className="orders-status-picker" name="status" aria-label="Filtrar por estado">
                  <option value="">Todos</option>
                  {orderStatuses.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
                </select>
              </label>
              <label>
                Novedades
                <select className="orders-status-picker" name="activity" aria-label="Filtrar por novedades">
                  <option value="">Todos</option>
                  {Object.entries(orderActivities).map(([value, activity]) => <option key={value} value={value}>{activity.filter}</option>)}
                </select>
              </label>
              <div className="orders-filter-dates" role="group" aria-label="Fecha de creación">
                <label>Desde<input name="from" type="date" /></label>
                <label>Hasta<input name="to" type="date" aria-invalid={Boolean(filterError)} aria-describedby={filterError ? "orders-date-error" : undefined} /></label>
              </div>
              {filterError && <p className="orders-feedback" id="orders-date-error" role="alert"><PieceIcon name="Advertencia" />{filterError}</p>}
              <div className="orders-filter-actions">
                <button className="orders-button orders-bulk-delete" type="button" aria-haspopup="dialog"
                  disabled={!bulkOrders.length || listLoading || busy || deleting}
                  onClick={() => confirmDeletion({ kind: "bulk", orders: bulkOrders })}>
                  <PieceIcon name="Eliminar" />Eliminar seleccionados{bulkOrders.length ? ` (${bulkOrders.length})` : ""}
                </button>
                <button className="orders-button" type="reset"><PieceIcon name="Limpiar filtros" />Limpiar filtros</button>
                <button className="orders-button orders-primary" type="submit"><PieceIcon name="Buscar" />Buscar</button>
              </div>
            </form>
            <div className="orders-list-toolbar">
              <div className="orders-list-summary">
                <p role="status" aria-label="Resultados de búsqueda">{listLoading ? loadingListMessage : listError ? "Resultados no disponibles" : `${total} ${total === 1 ? "diseño" : "diseños"}`}</p>
                {!listLoading && !listError && total > pageSize && <span>{page * pageSize + 1}–{Math.min((page + 1) * pageSize, total)} de {total}</span>}
              </div>
              {(total > 0 || page > 0) && <nav className="orders-pagination" aria-label="Páginas de diseños">
                <button type="button" className="orders-button" disabled={!page || listLoading} onClick={() => goToPage(page - 1)}><PieceIcon name="Volver" />Anterior</button>
                <span>Página {page + 1} de {pageCount}</span>
                <button type="button" className="orders-button" disabled={page + 1 >= pageCount || listLoading} onClick={() => goToPage(page + 1)}>Siguiente<PieceIcon name="Siguiente" /></button>
              </nav>}
            </div>
            <div ref={resultsRef} className="orders-results" role="region" aria-label="Resultados de pedidos" aria-busy={listLoading} tabIndex={0}>
              {listLoading && <div className="orders-list-loader" aria-hidden="true"><span className="orders-action-spinner" />{loadingListMessage}</div>}
              {!listLoading && listError && <div className="orders-list-empty">
                <p role="alert">{listError}</p>
                <button type="button" className="orders-button" onClick={() => { setListLoading(true); setListRequest(n => n + 1); }}><PieceIcon name="Actualizar" />Reintentar</button>
              </div>}
              {!listLoading && orders.length > 0 && <>
                <div className="orders-row-head">
                  <label className="orders-page-select">
                    <input type="checkbox" checked={allVisibleChecked} disabled={busy || deleting || !deletableOrders.length}
                      ref={input => { if (input) input.indeterminate = someVisibleChecked; }}
                      onChange={event => setCheckedOrders(new Set(event.target.checked ? deletableOrders.map(order => order.id) : []))} />
                    <span>Seleccionar todos los diseños de esta página que se pueden eliminar</span>
                  </label>
                  <span>Contacto / referencia</span><span>Última edición</span><span>Estado</span>
                </div>
                <ul className="orders-list">{orders.map(order => (
                  <li key={order.id}>
                    <label className="orders-row-select">
                      <input type="checkbox" aria-label={`Seleccionar ${orderReference(order.order_number)}`}
                        checked={canDeleteOrder(order.status) && checkedOrders.has(order.id)} disabled={busy || deleting || !canDeleteOrder(order.status)}
                        onChange={event => {
                          const checked = event.target.checked;
                          setCheckedOrders(previous => {
                            const next = new Set(previous);
                            if (checked) next.add(order.id);
                            else next.delete(order.id);
                            return next;
                          });
                        }} />
                    </label>
                    <button type="button" className="orders-row" aria-haspopup="dialog" aria-controls="orders-detail-panel" aria-expanded={detailId === order.id || selected === orderReference(order.order_number)} disabled={busy || listLoading} onClick={e => {
                      if (selected === orderReference(order.order_number)) return;
                      selectedRow.current = e.currentTarget;
                      selectOrder(orderReference(order.order_number));
                    }}>
                      <span className="orders-contact">
                        <strong>{order.customer_name}</strong>
                        <span className="orders-contact-meta">
                          <span className="orders-code">{orderReference(order.order_number)}</span>
                          {order.unread_activity && <span className="orders-activity" data-activity={order.unread_activity}>
                            <PieceIcon name={orderActivities[order.unread_activity].icon} />{orderActivities[order.unread_activity].label}
                          </span>}
                        </span>
                      </span>
                      <time dateTime={order.updated_at}>{dateFormatter.format(new Date(order.updated_at))}</time>
                      <OrderStatusBadge status={order.status} />
                      <span className="orders-row-chevron"><PieceIcon name="Siguiente" /></span>
                    </button>
                  </li>
                ))}</ul>
              </>}
              {!listLoading && !listError && !orders.length && <div className="orders-list-empty">
                <PieceIcon name="Buscar" />
                <strong>{hasFilters ? "No encontramos diseños con estos filtros" : "Todavía no hay diseños recibidos"}</strong>
                {hasFilters && <p>Probá con otra búsqueda o cambiá los filtros.</p>}
              </div>}
            </div>
          </section>
        </div>
      </div>
      <dialog id="orders-detail-panel" ref={detailRef} className="orders-detail" aria-labelledby="team-order-title"
        onCancel={event => {
          if (event.target !== event.currentTarget) return;
          event.preventDefault();
          if (!busy && !deleting) selectOrder("");
        }}>
        <div className="orders-detail-header">
          <h2 id="team-order-title">{detail ? orderReference(detail.order_number) : "Detalle del pedido"}</h2>
          {selected && <button type="button" className="orders-button orders-close" disabled={busy || deleting} aria-label="Cerrar detalle" onClick={() => selectOrder("")}><PieceIcon name="Cerrar" /></button>}
        </div>
        {detail && detailStatus && <span className="orders-state orders-status-control" data-state={detailStatus.value}>
          <PieceIcon name={detailStatus.icon} />
          <select className="orders-status-picker" aria-label="Estado del pedido" disabled={statusDisabled} value={detailStatus.value} onChange={event => {
            detailDirty.current = true;
            const next = event.target.value as OrderStatus;
            setPendingStatus(next === detail.status ? null : next);
          }}>
            {orderStatuses.filter(({ value }) => canSelectOrderStatus(detail.status, value))
              .map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
          <PieceIcon name="Siguiente" />
        </span>}
        {detail && !detail.deletion_pending && <div className="orders-detail-tabs" role="tablist" aria-label="Secciones del pedido"
          onKeyDown={event => {
            const key = event.key;
            if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(key)) return;
            event.preventDefault();
            const next = key === "Home" ? "diseno" : key === "End" ? "pedido" : detailTab === "diseno" ? "pedido" : "diseno";
            openDetailTab(next);
            event.currentTarget.querySelector<HTMLButtonElement>(`#orders-tab-${next}`)?.focus();
          }}>
          {detailTabs.map(({ id, label, icon }) => <button key={id} id={`orders-tab-${id}`} type="button"
            role="tab" aria-selected={detailTab === id} tabIndex={detailTab === id ? 0 : -1}
            aria-controls={`orders-pane-${id}`} onClick={() => openDetailTab(id)}>
            <PieceIcon name={icon} />{label}
          </button>)}
        </div>}
        <div ref={detailScrollRef} className="orders-detail-scroll">
          {selected && error && <p className="orders-feedback" role="alert"><PieceIcon name="Advertencia" />{error}</p>}
          {selected && !detail && !error && <p className="orders-detail-placeholder" role="status">Cargando pedido…</p>}
          {detail && <>
            {!detail.deletion_pending && <div id="orders-pane-diseno" role="tabpanel" aria-labelledby="orders-tab-diseno"
              hidden={detailTab !== "diseno"}>
              <div className="orders-detail-preview">
                <div className="orders-design-summary">
                  <dl className="orders-metadata">
                    <div><dt>Creado</dt><dd><time dateTime={detail.created_at}>{dateFormatter.format(new Date(detail.created_at))}</time></dd></div>
                    <div><dt>Última edición</dt><dd><time dateTime={detail.updated_at}>{dateFormatter.format(new Date(detail.updated_at))}</time></dd></div>
                  </dl>
                  {isProtectedOrder(detail.status) && detail.production_file_id && <p className="orders-design-name">
                    <strong>Combo de producción</strong> · {detail.production_combo ? productionComboLabels[detail.production_combo] : "Sin combo"}
                  </p>}
                </div>
                <div className="orders-preview-media">
                  <div className="orders-preview-stage" aria-busy={Boolean(hasStoredTemplate && !imageUrl && !previewFailed)}>
                    {imageUrl ? <Image src={imageUrl} alt="Plantilla plana del diseño" width={672} height={560} unoptimized onError={() => { setPreviewImage(null); setPreviewFailed(true); }} />
                      : hasStoredTemplate && !previewFailed ? <p role="status">Cargando plantilla…</p>
                        : <FlatPreview draft={detail.design} images={noPreviewImages} logoUrl={null} flatOnly />}
                  </div>
                  {!imageUrl && (!hasStoredTemplate || previewFailed) &&
                    Object.values(detail.design.pieces).some(piece => piece.asset && !piece.hidden) &&
                    <p className="orders-design-name">La plantilla reconstruida puede omitir imágenes originales que no están disponibles.</p>}
                </div>
                <div className="orders-design-tools" role="group" aria-label="Acciones del diseño">
                  {db && canProduce ? <ProductionAction key={`production-${detail.id}`} db={db} order={detail} onPickerVisibilityChange={showDetailPicker}
                    disabled={writeDisabled || deleting} hasChanges={() => detailDirty.current} onUploaded={cleanupPending => {
                      editDesignLink.current?.focus({ preventScroll: true });
                      updates.current?.postMessage(detail.id);
                      setListLoading(true); setRevision(value => value + 1);
                      setActionAlert(cleanupPending
                        ? { kind: "warning", message: "PDF guardado en Drive. Quedó pendiente limpiar las versiones anteriores." }
                        : { kind: "success", message: "PDF guardado en Drive. El pedido pasó a producción." });
                    }} /> : detail.production_folder_id && <a className="orders-button" target="_blank" rel="noopener noreferrer"
                    href={`https://drive.google.com/drive/folders/${encodeURIComponent(detail.production_folder_id)}`}>
                    <PieceIcon name="Carpeta" />Abrir carpeta en Drive
                  </a>}
                  {canEdit && <Link ref={editDesignLink} className="orders-button" href={`/admin?id=${orderReference(detail.order_number)}&editar=1`}
                    target="_blank" rel="noopener noreferrer">
                    <PieceIcon name="Editar" />Editar diseño
                  </Link>}
                  {publicViewHref && <button type="button" className="orders-button" disabled={busy || deleting}
                    onClick={() => void copyDesignLink(publicViewHref)}>
                    <PieceIcon name="Duplicar" />Copiar enlace del diseño
                  </button>}
                  {db && detailTab === "diseno" && <OrderDesignHistory key={`history-${detail.id}`} db={db} id={detail.id}
                    updatedAt={detail.updated_at} locked={isProtectedOrder(detail.status)} disabled={busy || deleting}
                    hasChanges={() => detailDirty.current}
                    restored={cleanupPending => {
                      updates.current?.postMessage(detail.id);
                      setListLoading(true); setPreviewFailed(false); setRevision(value => value + 1);
                      setActionAlert(cleanupPending
                        ? { kind: "warning", message: "Versión restaurada. Quedaron archivos históricos pendientes de limpiar." }
                        : { kind: "success", message: "Versión restaurada." });
                    }}
                    cleanupFinished={complete => setActionAlert(complete
                      ? { kind: "success", message: "Versiones anteriores eliminadas." }
                      : { kind: "warning", message: "Quedaron archivos históricos pendientes. Podés reintentar la limpieza." })} />}
                  {db && detailTab === "diseno" && isProtectedOrder(detail.status) && detail.production_folder_id && detail.production_file_id &&
                    <ProductionShare key={detail.id + detail.production_folder_id + productionShareRevision} db={db} id={detail.id}
                      disabled={busy || deleting} image={previewImage}
                      imagePending={Boolean(hasStoredTemplate && !imageUrl && !previewFailed)}
                      savedCombo={detail.production_combo} canChooseCombo={detail.status === "en_produccion"}
                      onSaved={combo => {
                        setDetail(current => current?.id === detail.id ? { ...current, production_combo: combo } : current);
                        updates.current?.postMessage(detail.id);
                        setActionAlert({ kind: "success", message: "Selección registrada en el pedido." });
                      }}
                      onCopied={() => setActionAlert({ kind: "success", message: "Mensaje del pedido copiado." })} />}
                </div>
              </div>
            </div>}
            <div id="orders-pane-pedido" role={detail.deletion_pending ? undefined : "tabpanel"}
              aria-labelledby={detail.deletion_pending ? undefined : "orders-tab-pedido"}
              hidden={!detail.deletion_pending && detailTab !== "pedido"}>
              <form id="orders-detail-form" className="orders-detail-form" onChange={() => { if (!protectedOrder) detailDirty.current = true; }} onSubmit={e => { e.preventDefault(); void save(); }}>
                <section className="orders-form-section" aria-labelledby="orders-contact-title">
                  <h3 id="orders-contact-title">Contacto</h3>
                  <label>Nombre del contacto<input disabled={writeDisabled} value={detail.customer_name} maxLength={100} onChange={e => setDetail({ ...detail, customer_name: e.target.value })} /></label>
                  <fieldset className="order-phone orders-detail-phone" disabled={writeDisabled}>
                    <legend>WhatsApp</legend>
                    <PhoneCountryPicker country={phoneFields.country} onSelect={country => {
                      detailDirty.current = true;
                      setPhoneFields(fields => ({ ...fields, country }));
                    }} />
                    <label className="order-phone-number">Número con código de área
                      <input type="tel" autoComplete="tel-national" maxLength={30} value={phoneFields.number}
                        placeholder={phoneFields.country === defaultPhoneCountry ? "Ej.: 9 351 555 0123" : undefined}
                        onChange={e => setPhoneFields({ ...phoneFields, number: e.target.value })}
                        onPaste={e => {
                          const value = e.clipboardData.getData("text").trim();
                          if (!/^(?:\+|00)/.test(value)) return;
                          const pasted = contactPhoneFields(value);
                          if (pasted.number === value) return;
                          e.preventDefault();
                          detailDirty.current = true;
                          setPhoneFields(pasted);
                        }} />
                    </label>
                  </fieldset>
                </section>
                <section className="orders-form-section" aria-labelledby="orders-personalization-title">
                  <h3 id="orders-personalization-title">Vasos y personalización</h3>
                  {db && protectedOrder && detail.production_folder_id && detail.production_file_id && !detail.deletion_pending
                    ? <ProductionAdjustments key={detail.id + detail.status} db={db} order={detail} disabled={busy || deleting}
                      refresh={productionShareRevision}
                      onSaved={(kind, reopened) => {
                        setProductionShareRevision(value => value + 1);
                        updates.current?.postMessage(detail.id);
                        if (reopened) {
                          setListLoading(true);
                          setRevision(value => value + 1);
                          openDetailTab("diseno");
                        }
                        setActionAlert({ kind: "success", message: reopened ? "PDF adicional guardado en Drive. El pedido volvió a producción."
                          : kind === "add" ? "PDF adicional guardado en Drive." : "PDF principal actualizado en Drive." });
                      }} />
                    : <>
                  <OrderQuantity value={quantityEntry} onChange={setQuantityEntry} disabled={writeDisabled} nameCount={orderNames.count} />
                  <OrderNames key={detail.id} model={orderNames} entry={nameEntry} onEntryChange={setNameEntry}
                    onChange={rows => {
                      detailDirty.current = true;
                      if (rows.length > orderNames.rows.length) {
                        setQuantityEntry(current => Number(current) < rows.length ? String(rows.length) : current);
                      }
                      setDetail({ ...detail, design: { ...detail.design, ...nameFields(rows) } });
                    }} disabled={writeDisabled} unavailable={!hasNamePlacement}
                    unavailableDescription="El diseño se guardó sin ubicar el nombre del alumno. Podés consultar por WhatsApp si desean personalizar los vasos." />
                    </>}
                </section>
              </form>
            </div>
          </>}
        </div>
        {selected && <div className="orders-detail-alerts">{floatingAlert}</div>}
        {detail && (canDeleteOrder(detail.status) || (detail.status === "en_produccion" && !detail.deletion_pending)) &&
          <footer className="orders-form-actions" role="group" aria-label="Acciones del pedido">
            {canDeleteOrder(detail.status) && <button type="button" className="orders-button orders-delete-trigger"
              disabled={busy || deleting} aria-haspopup="dialog" onClick={() => confirmDeletion({ kind: "single", orders: [detail] })}>
              <PieceIcon name="Eliminar" /><span>{detail.deletion_pending ? "Reintentar eliminación" : "Eliminar diseño"}</span>
            </button>}
            {detail.status === "en_produccion" && <button type="button" className="orders-button orders-primary"
              disabled={busy || !pendingStatus} onClick={() => void save(true)}>
              <PieceIcon name="Guardar" /><span>{busy ? "Guardando…" : "Guardar estado"}</span>
            </button>}
            {!protectedOrder && <button type="submit" form="orders-detail-form" className="orders-button orders-primary"
              disabled={writeDisabled || !isCupQuantity(Number(quantityEntry), orderNames.count) || orderNames.invalid}>
              <PieceIcon name="Guardar" /><span>{busy ? "Guardando…" : "Guardar cambios"}</span>
            </button>}
          </footer>}
      </dialog>
      <dialog ref={deleteDialog} className="orders-delete-dialog" aria-labelledby="orders-delete-title" aria-describedby="orders-delete-description"
        onCancel={event => { if (deleting) event.preventDefault(); }}>
        <span className="orders-delete-icon"><PieceIcon name="Eliminar" /></span>
        <h3 id="orders-delete-title">{bulkTargets
          ? `¿Eliminar ${bulkTargets.length} ${bulkTargets.length === 1 ? "diseño seleccionado" : "diseños seleccionados"}?`
          : deleteSelection ? `¿Eliminar ${orderReference(deleteSelection.orders[0].order_number)}?` : "Eliminar diseño"}</h3>
        <p id="orders-delete-description">{bulkTargets && bulkTargets.length > 1
          ? "Se borrarán los pedidos seleccionados, sus archivos y las carpetas que tengan vinculadas en Google Drive. Esta acción es permanente."
          : "Se borrarán el pedido, sus archivos y la carpeta vinculada en Google Drive, si existe. Esta acción es permanente."}</p>
        {bulkTargets && <ul className="orders-delete-references" aria-label="Referencias a eliminar">
          {bulkTargets.map(order => <li key={order.id} className="orders-code">{orderReference(order.order_number)}</li>)}
        </ul>}
        <div className="orders-delete-actions">
          <button type="button" className="orders-button" disabled={deleting} onClick={() => deleteDialog.current?.close()}><PieceIcon name="Cerrar" />Cancelar</button>
          <button type="button" className="orders-button orders-delete-confirm" disabled={deleting} onClick={() => void removeDesigns()}>
            <PieceIcon name="Eliminar" />{deleting ? "Eliminando…" : "Eliminar definitivamente"}
          </button>
        </div>
        <AdminActionAlert alert={deleteAlert} dismiss={setDeleteAlert} />
      </dialog>
      {!selected && floatingAlert}
    </main>
  );
}
