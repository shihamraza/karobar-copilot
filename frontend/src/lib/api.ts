// Typed client for the FastAPI backend (docs/API.md, docs/openapi.json). Not wired yet: the screens
// still read the in-browser demo store (src/lib/store.tsx). To go live, call these from TanStack Query
// hooks (refetchInterval: 2000 for live updates) and replace the matching store action bodies.
// Money from the API is integer paisa: divide by 100 before display. Datetimes are UTC.
import { session } from "./auth";

export const API_URL = (import.meta.env["VITE_API_URL"] as string | undefined) ?? "http://localhost:8000";
export const health = () => fetch(`${API_URL}/api/health`, { signal: AbortSignal.timeout(2500) }).then((r) => (r.ok ? (r.json() as Promise<{ aws_mock: boolean; whatsapp_enabled: boolean; bedrock_available: boolean; business_type: string }>) : Promise.reject(new Error(String(r.status)))));

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
  const token = session()?.token;
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(token && !token.startsWith("demo-") ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok) throw new ApiError(res.status, (await res.text().catch(() => "")) || res.statusText);
  return (res.status === 204 ? undefined : await res.json()) as T;
}
const get = <T>(p: string) => call<T>("GET", p);
const post = <T>(p: string, b?: unknown) => call<T>("POST", p, b ?? {});
const patch = <T>(p: string, b: unknown) => call<T>("PATCH", p, b);
const qs = (o: Record<string, string | number | boolean | undefined>) => {
  const e = Object.entries(o).filter(([, v]) => v !== undefined && v !== "");
  return e.length ? `?${new URLSearchParams(e.map(([k, v]) => [k, String(v)])).toString()}` : "";
};

export const api = {
  login: (pin: string, role: "owner" | "staff") => post<{ token: string }>("/api/auth/login", { pin, role }),
  health: () => get<unknown>("/api/health"),
  counts: () => get<Record<string, number>>("/api/counts"),
  settings: () => get<unknown>("/api/settings"),
  updateSettings: (b: unknown) => patch<unknown>("/api/settings", b),
  resetDemo: (preset: "home_bakery" | "restaurant" | "general", opts: { clean?: boolean; name?: string } = {}) => post("/api/demo/reset", { preset, ...opts }),
  decisions: () => get<unknown[]>("/api/debug/decisions"),
  // Simulator (main demo screen)
  simulatorCustomers: () => get<unknown[]>("/api/simulator/customers"),
  simulatorSend: (b: { customer_id?: number; phone_or_handle?: string; name?: string; text: string }) => post<{ customer_id: number; conversation_id: number; replies: { text: string; quick_replies?: string[] }[] }>("/api/simulator/send", b),
  simulatorVoice: (customerId: number, transcriptHint: string) => post(`/api/simulator/voice${qs({ customer_id: customerId, transcript_hint: transcriptHint })}`),
  // Inbox
  conversations: () => get<unknown[]>("/api/conversations"),
  conversation: (id: number) => get<unknown>(`/api/conversations/${id}`),
  reply: (id: number, text: string) => post(`/api/conversations/${id}/reply`, { text }),
  pause: (id: number, paused: boolean) => post(`/api/conversations/${id}/pause`, { paused }),
  draftMessage: (id: number, text: string) => post(`/api/conversations/${id}/draft-message`, { text }),
  resetConversation: (id: number) => post(`/api/conversations/${id}/reset-state`),
  // Orders
  orders: (f: { include_closed?: boolean; date_from?: string; date_to?: string } = {}) => get<unknown[]>(`/api/orders${qs(f)}`),
  ordersQuery: (query: string) => get<unknown[]>(`/api/orders?${query}`),
  order: (id: number) => get<unknown>(`/api/orders/${id}`),
  createOrder: (b: unknown) => post("/api/orders", b),
  updateOrder: (id: number, b: unknown) => patch(`/api/orders/${id}`, b),
  moveOrder: (id: number, to_status: string) => post(`/api/orders/${id}/status`, { to_status }), // 409 = move not allowed
  setPayment: (id: number, b: unknown) => post(`/api/orders/${id}/payment`, b),
  assignRider: (id: number) => post(`/api/orders/${id}/assign-rider`),
  notifyCustomer: (id: number) => post(`/api/orders/${id}/notify-customer`),
  // Approvals, escalations, notifications
  approvals: (status = "pending") => get<unknown[]>(`/api/approvals?status=${encodeURIComponent(status)}`), // "" = every status
  // Deliveries (Demo Courier): booking waits for a delivery_booking approval.
  deliveries: () => get<unknown[]>("/api/deliveries"),
  requestDelivery: (orderId: number, simulate_failure: boolean) => post(`/api/orders/${orderId}/delivery`, { simulate_failure }),
  retryDelivery: (id: number) => post(`/api/deliveries/${id}/retry`),
  cancelDelivery: (id: number) => post(`/api/deliveries/${id}/cancel`),
  markDelivered: (id: number) => post(`/api/deliveries/${id}/mark-delivered`),
  // Manual production-schedule items
  scheduleItems: () => get<unknown[]>("/api/schedule/items"),
  addScheduleItem: (b: unknown) => post("/api/schedule/items", b),
  updateScheduleItem: (id: number, b: unknown) => call("PATCH", `/api/schedule/items/${id}`, b),
  removeScheduleItem: (id: number) => call("DELETE", `/api/schedule/items/${id}`),
  approve: (id: number, b: { edited_text?: string; note?: string } = {}) => post(`/api/approvals/${id}/approve`, b),
  reject: (id: number, note?: string) => post(`/api/approvals/${id}/reject`, { note }),
  escalations: (status = "open") => get<unknown[]>(`/api/escalations?status=${encodeURIComponent(status)}`),
  resolveEscalation: (id: number) => post(`/api/escalations/${id}/resolve`),
  notifications: () => get<unknown[]>("/api/notifications"),
  readNotification: (id: number) => post(`/api/notifications/${id}/read`),
  readAllNotifications: () => post("/api/notifications/read-all"),
  ownerMessages: () => get<unknown[]>("/api/owner-messages"),
  // Customers, catalog, inventory
  customers: (f: { q?: string; owes?: boolean } = {}) => get<unknown[]>(`/api/customers${qs(f)}`),
  createCustomer: (b: { name: string; phone_or_handle: string; channel?: string; language_preference?: string; preferred_script?: string }) => post<{ id: number }>("/api/customers", b),
  customer: (id: number) => get<unknown>(`/api/customers/${id}`),
  updateCustomer: (id: number, b: unknown) => patch(`/api/customers/${id}`, b),
  products: () => get<unknown[]>("/api/products"),
  createProduct: (b: unknown) => post("/api/products", b),
  updateProduct: (id: number, b: unknown) => patch(`/api/products/${id}`, b),
  recipe: (productId: number) => get<unknown[]>(`/api/products/${productId}/recipe`),
  addRecipeLine: (b: unknown) => post("/api/recipes", b),
  deleteRecipeLine: (id: number) => call("DELETE", `/api/recipes/${id}`),
  inventory: () => get<unknown[]>("/api/inventory"),
  createInventoryItem: (b: unknown) => post("/api/inventory", b),
  updateInventoryItem: (id: number, b: unknown) => patch(`/api/inventory/${id}`, b),
  adjustStock: (id: number, b: { change: number; reason: string; note?: string }) => post(`/api/inventory/${id}/adjust`, b),
  stockLogs: () => get<unknown[]>("/api/inventory/logs"),
  shoppingList: () => get<unknown>("/api/inventory/shopping-list"),
  shortages: () => get<unknown[]>("/api/inventory/shortages"),
  // Money, dashboard, schedule, summary
  finance: (f: { range?: string } = {}) => get<unknown>(`/api/finance${qs(f)}`),
  debtors: () => get<unknown[]>("/api/finance/debtors"),
  productProfit: () => get<unknown[]>("/api/finance/products"),
  dashboard: () => get<unknown>("/api/dashboard"),
  insights: () => get<unknown>("/api/dashboard/insights"),
  capacity: () => get<unknown[]>("/api/schedule/capacity"),
  production: () => get<unknown[]>("/api/schedule/production"),
  summaryPreview: () => get<unknown>("/api/summary/preview"),
  sendSummary: () => post("/api/summary/send-now"),
  // Added by A on 12 Dec (FR-SCH-7, FR-BI-7, FR-SCH-6)
  atRisk: () => get<{ order_id: number; deadline: string; reason: string }[]>("/api/schedule/at-risk"),
  seasonal: () => get<unknown>("/api/dashboard/seasonal"),
  reservations: (f: { day?: string; days?: number } = {}) => get<unknown[]>(`/api/reservations${qs(f)}`),
  createReservation: (b: { customer_name: string; customer_phone?: string; party_size: number; when: string; table_number?: string; notes?: string }) => post("/api/reservations", b), // 409 -> detail.next_available
};
