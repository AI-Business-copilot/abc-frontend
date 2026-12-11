import { apiRequest } from "@/services/api.service";
import type { ScannedLotItem } from "@/types/audit";
import type {
  ApproveScrapResult,
  DisposalDossierReport,
  DisposalMethod,
  ExpiringBatchesResponse,
  ExpiringLotsResponse,
  ExpiringProductsResponse,
  LotAttentionResponse,
  LotHandling,
  LotReturnEvent,
  LotStatus,
  QuarantineEvent,
  QuarantineReason,
  RejectionReasonCode,
  ScrapCauseCode,
  ScrapOrder,
  ScrapOrderDetail,
  ScrapOrdersResponse,
  ScrapStatistics,
  ScrapStatus,
  ScrapTask,
} from "@/types/scrap";

const base = "/inventory";

function query(params: Record<string, string | number | undefined>) {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const text = search.toString();
  return text ? `?${text}` : "";
}

export const scrapApi = {
  getExpiringLots(params: { status?: LotStatus; skip?: number; take?: number } = {}) {
    return apiRequest<ExpiringLotsResponse>(`${base}/lots/expiring${query(params)}`);
  },

  /** Same list, but paged over batches: one entry per lot number with its variant items inside. */
  getExpiringBatches(params: { status?: LotStatus; skip?: number; take?: number } = {}) {
    return apiRequest<ExpiringBatchesResponse>(
      `${base}/lots/expiring${query({ ...params, groupBy: "lot" })}`,
    );
  },

  /**
   * Same list, but paged over products: one entry per product with its SKUs and their lots.
   * Pass `focus` (a lot item id) to open the list on that lot: the answer names the tab and page that hold it.
   */
  getExpiringProducts(params: { status?: LotStatus; skip?: number; take?: number; focus?: string } = {}) {
    return apiRequest<ExpiringProductsResponse>(
      `${base}/lots/expiring${query({ ...params, groupBy: "product" })}`,
    );
  },

  /** Expired and unsellable lots still in stock, with what has been done about each. */
  getLotAttention(params: { skip?: number; take?: number } = {}) {
    return apiRequest<LotAttentionResponse>(`${base}/lots/attention${query(params)}`);
  },

  /**
   * Confirms that `quantity` more units of the lot item were pulled off the shelf. Counts add up to the lot's stock;
   * quarantined units can still go back to the supplier on a return slip.
   */
  quarantineLot(lotId: string, lotItemId: string, body: { quantity: number; note?: string; reason?: QuarantineReason }) {
    return apiRequest<{ id: string; quarantineQty: number | null; quarantine: { quantity: number; stock: number; defective?: number; reason?: QuarantineReason; state: "PARTIAL" | "FULL" } }>(
      `${base}/lots/${lotId}/items/${lotItemId}/quarantine`,
      { method: "POST", body: JSON.stringify({ quantity: body.quantity, note: body.note?.trim() || undefined, reason: body.reason ?? "NEAR_EXPIRY" }) },
    );
  },

  /** The lot item's handling history, newest first: quarantine confirmations and the return slips that took units back. */
  quarantineHistory(lotId: string, lotItemId: string) {
    return apiRequest<{ items: QuarantineEvent[]; returns?: LotReturnEvent[] }>(`${base}/lots/${lotId}/items/${lotItemId}/quarantine`);
  },

  /** The current handling of several lot items, keyed by id: the alerts use it to show what changed since the analysis. */
  lotItemsHandling(lotItemIds: string[]) {
    return apiRequest<{ handling: Record<string, LotHandling | null> }>(`${base}/lot-items/handling?ids=${lotItemIds.map(encodeURIComponent).join(",")}`);
  },

  /** A lot item's handling at its mark. */
  lotHandling(lotId: string, lotItemId: string) {
    return apiRequest<{ handling: LotHandling | null }>(`${base}/lots/${lotId}/items/${lotItemId}/handling`);
  },

  listScrapOrders(params: { status?: ScrapStatus; skip?: number; take?: number } = {}) {
    return apiRequest<ScrapOrdersResponse>(`${base}/scrap-orders${query(params)}`);
  },

  getScrapOrder(id: string) {
    return apiRequest<ScrapOrderDetail>(`${base}/scrap-orders/${id}`);
  },

  /**
   * Creates the order and its evidence photos in one request. Photos cannot be added or removed afterward.
   * The cause, the disposal method and the disposal location are required: the tax dossier asks for
   * them, and the server refuses an order that leaves one of them out. The server quarantines the
   * whole lot as soon as the order exists.
   * No quantity is sent for an expired lot: the order always covers the whole stock of the lot
   * item, and the server reads the balance to know how much that is. A lot that is still sellable
   * is scrapped only for its broken units, so the quantity is sent and the server checks it
   * against the broken units the lot actually holds.
   */
  createScrapOrder(body: {
    /** The expired lot item the scrap is taken from. */
    lotItemId: string;
    /** Why the goods are lost, as the disposal dossier states it. */
    causeCode: ScrapCauseCode;
    /**
     * What exactly happened to the goods, in the words of the staff. Only the causes that mean
     * physical damage take one; the server refuses those without it.
     */
    causeDetail?: string;
    /** How the goods are destroyed. */
    disposalMethod: DisposalMethod;
    /** Where the goods are destroyed. */
    disposalLocation: string;
    /**
     * The code of the lot label the staff scanned. The server checks that it points at the lot
     * item of the order.
     */
    scannedBarcode?: string;
    /**
     * How many broken units the order covers. Only for a lot that is still sellable; the server
     * refuses a quantity that is more than the broken units the lot holds.
     */
    quantity?: number;
    images: File[];
  }) {
    const form = new FormData();
    form.append("lotItemId", body.lotItemId);
    form.append("causeCode", body.causeCode);
    if (body.causeDetail) form.append("causeDetail", body.causeDetail);
    form.append("disposalMethod", body.disposalMethod);
    form.append("disposalLocation", body.disposalLocation);
    if (body.scannedBarcode) form.append("scannedBarcode", body.scannedBarcode);
    if (body.quantity !== undefined) form.append("quantity", String(body.quantity));
    for (const image of body.images) form.append("files", image);
    return apiRequest<ScrapOrder>(`${base}/scrap-orders`, {
      method: "POST",
      body: form,
    });
  },

  updateScrapOrder(id: string, body: { causeCode?: ScrapCauseCode; causeDetail?: string }) {
    return apiRequest<ScrapOrder>(`${base}/scrap-orders/${id}`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },

  deleteScrapOrder(id: string) {
    return apiRequest<void>(`${base}/scrap-orders/${id}`, { method: "DELETE" });
  },

  approveScrapOrder(id: string, reviewedImageIds: string[], countSource?: "CREATOR" | "SECOND_COUNTER") {
    return apiRequest<ApproveScrapResult>(`${base}/scrap-orders/${id}/approve`, {
      method: "PATCH",
      body: JSON.stringify({ reviewedImageIds, ...(countSource ? { countSource } : {}) }),
    });
  },
  recordScrapCount(id: string, body: { countedQty: number; note?: string; images: File[] }) {
    const form = new FormData();
    form.append("countedQty", String(body.countedQty));
    if (body.note) form.append("note", body.note);
    for (const image of body.images) form.append("files", image);
    return apiRequest<ScrapOrder>(`${base}/scrap-orders/${id}/count`, { method: "PATCH", body: form });
  },
  respondScrapSecondCounter(id: string, body: { action: "accept" | "decline"; note?: string }) {
    return apiRequest<ScrapOrder>(`${base}/scrap-orders/${id}/second-counter/respond`, { method: "PATCH", body: JSON.stringify(body) });
  },
  volunteerScrapSecondCounter(id: string) {
    return apiRequest<ScrapOrder>(`${base}/scrap-orders/${id}/second-counter/volunteer`, { method: "POST" });
  },
  assignScrapSecondCounter(id: string, secondCounterUserId: string) {
    return apiRequest<ScrapOrder>(`${base}/scrap-orders/${id}/second-counter`, { method: "PATCH", body: JSON.stringify({ secondCounterUserId }) });
  },

  rejectScrapOrder(id: string, body: { reasonCode: RejectionReasonCode; note?: string }) {
    return apiRequest<ScrapOrder>(`${base}/scrap-orders/${id}/reject`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },

  /** Owner only. Closes a pending order without approving it; the lot stays quarantined. */
  cancelScrapOrder(id: string, note?: string) {
    return apiRequest<ScrapOrder>(`${base}/scrap-orders/${id}/cancel`, {
      method: "PATCH",
      body: JSON.stringify({ note: note?.trim() || undefined }),
    });
  },

  getScrapStatistics() {
    return apiRequest<ScrapStatistics>(`${base}/scrap-statistics`);
  },

  /** Owner only. Records the day the goods were physically destroyed. */
  confirmScrapDisposal(id: string, disposalDate?: string) {
    return apiRequest<{ scrapOrder: ScrapOrder; disposalDate: string }>(
      `${base}/scrap-orders/${id}/confirm-disposal`,
      {
        method: "PATCH",
        body: JSON.stringify(disposalDate ? { disposalDate } : {}),
      },
    );
  },

  /** The dossier as JSON. The frontend turns it into the printable PDF. */
  getScrapDossierReport(id: string) {
    return apiRequest<DisposalDossierReport>(`${base}/scrap-orders/${id}/dossier-report`);
  },

  /**
   * Records the parts of the disposal dossier: the cause, how and where the goods are destroyed,
   * the council members, the amount recovered from an insurer and the tax fields that decide what
   * may be written off. Every field is optional, so the dossier can be filled in over several steps.
   */
  updateScrapDossier(
    id: string,
    body: {
      causeCode?: ScrapCauseCode;
      /** What exactly happened to the goods, in the words of the staff. */
      causeDetail?: string;
      disposalMethod?: DisposalMethod;
      disposalLocation?: string;
      disposalDate?: string;
      compensatedAmount?: number;
      witnessNames?: string;
      /** The provision already set aside for this loss. */
      provisionAmount?: number;
    },
  ) {
    return apiRequest<ScrapOrder>(`${base}/scrap-orders/${id}/dossier`, {
      method: "PATCH",
      body: JSON.stringify(body),
    });
  },

  /**
   * The lot item a scanned label points at. F07 uses it to check the row being counted and F08
   * uses it to check the lot item the scrap order is about.
   */
  getLotItemByBarcode(barcode: string) {
    return apiRequest<ScannedLotItem>(
      `${base}/lot-items/barcode/${encodeURIComponent(barcode.trim())}`,
    );
  },

  /**
   * The Owner hands a lot to one employee, who then files the scrap order. The photos
   * have to come from the person in front of the goods, so the Owner gives the work away.
   * A lot nobody was given stays open to every employee, as before.
   */
  assignScrapTask(lotId: string, lotItemId: string, assignedToUserId: string) {
    return apiRequest<ScrapTask>(
      `${base}/lots/${lotId}/items/${lotItemId}/scrap-task`,
      {
        method: "PATCH",
        body: JSON.stringify({ assignedToUserId }),
      },
    );
  },

  /** The Owner takes the task back, so any employee may file the order again. */
  unassignScrapTask(lotId: string, lotItemId: string) {
    return apiRequest<ScrapTask | null>(
      `${base}/lots/${lotId}/items/${lotItemId}/scrap-task`,
      { method: "DELETE" },
    );
  },
};
