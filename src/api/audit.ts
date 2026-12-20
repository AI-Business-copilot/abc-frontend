import { supabase } from '../lib/supabase';

const apiBaseUrl = import.meta.env.VITE_API_URL || 'http://localhost:5000/api';
const BASE_URL = `${apiBaseUrl}/inventory/audits`;

import type {
  ApproveItemResult,
  AuditItemAssignment,
  AuditItemCountImage,
  AuditItemHistory,
  CreateAuditRequest,
  ScannedLotItem,
  StockAudit,
  StockAuditItem,
  UpdateAuditItemRequest,
  VariantLot,
} from '../types/audit';

export type {
  ApproveItemResult,
  AuditItemAssignment,
  AuditItemCountImage,
  AuditItemHistory,
  CreateAuditRequest,
  ScannedLotItem,
  StockAudit,
  StockAuditItem,
  VariantLot,
};

export type UpdateCountRequest = UpdateAuditItemRequest & { countedQty: number };

export interface AuditItemRequest {
  variantId: string;
  lotItemId?: string | null;
  countedQty: number;
}

// Response types
interface PaginatedResponse<T> {
  items: T[];
  pagination: {
    page: number;
    pageSize: number;
    total: number;
    totalPages: number;
  };
  /** Audits per status, for the counts on the status tabs. */
  statusCounts?: Record<string, number>;
}

interface ErrorResponse {
  message: string;
}

// Helper function to handle errors
function handleApiError(error: any): never {
  if (error.response) {
    const data = error.response.data as ErrorResponse;
    throw new Error(data.message || `API Error: ${error.response.status}`);
  }
  throw error;
}

// Get auth token
async function getAuthHeaders() {
  const { data } = await supabase.auth.getSession();
  const token = data?.session?.access_token;

  if (!token) {
    throw new Error('Chưa đăng nhập');
  }

  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

// API Client functions
export interface BusinessMember {
  id: string;
  user: {
    id: string;
    email: string;
    fullName: string;
  };
  role: any;
  roleName: string;
  status: string;
  createdAt: string;
}

export const auditApi = {
  /**
   * Get business members (employees)
   */
  async getMembers(): Promise<{ members: BusinessMember[] }> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${apiBaseUrl}/businesses/members`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch members (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Create a new stock audit
   */
  async createAudit(payload: CreateAuditRequest): Promise<StockAudit> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to create audit (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * List audits with pagination and filtering
   */
  async listAudits(
    status?: string,
    page: number = 1,
    pageSize: number = 10
  ): Promise<PaginatedResponse<StockAudit>> {
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams();
      if (status) params.append('status', status);
      params.append('page', page.toString());
      params.append('pageSize', pageSize.toString());

      const response = await fetch(`${BASE_URL}?${params.toString()}`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch audits (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Get audit details by ID
   */
  async getAuditDetails(auditId: string): Promise<StockAudit> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        if (response.status === 404) {
          throw new Error('Không tìm thấy đợt kiểm kê');
        }
        throw new Error(`Failed to fetch audit (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Get the existing lots of a variant (number and expiry are autofilled from these)
   */
  async getLots(variantId: string): Promise<{ items: VariantLot[] }> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(
        `${apiBaseUrl}/inventory/lots?variantId=${encodeURIComponent(variantId)}`,
        { method: 'GET', headers }
      );

      if (!response.ok) {
        throw new Error(`Failed to fetch lots (${response.status})`);
      }

      const data = await response.json();
      return {
        items: (data.items ?? []).map((lot: VariantLot) => ({
          ...lot,
          // The server sends the status the lot carries in the database, so the quarantine is
          // read from it.
          isQuarantined: lot.status?.toUpperCase() === 'QUARANTINED',
        })),
      };
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Owner: add employee + variant + optional lot rows to an in-progress audit
   */
  async addItems(auditId: string, items: AuditItemAssignment[]): Promise<{ added: number }> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items/assign`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ items }),
      });

      if (!response.ok) {
        const error = await response.json();
        const failure = new Error(error.message || `Failed to add items (${response.status})`);
        // Keep the status so the caller can tell a conflict (409) from a generic failure.
        (failure as Error & { status?: number }).status = response.status;
        throw failure;
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Owner: reassign an item to a different employee, and set the second counter.
   *
   * Every row is counted by two people, so secondCounterUserId is required and must differ from
   * assignedToUserId.
   */
  async reassignItem(
    auditId: string,
    itemId: string,
    assignedToUserId: string,
    secondCounterUserId: string
  ): Promise<StockAuditItem> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items/${itemId}/assign`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ assignedToUserId, secondCounterUserId }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to reassign item (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Owner: put the same two people on many rows at once.
   *
   * A full store audit generates a row for every lot of the shop, so assigning the counters one
   * row per request would mean hundreds of requests. This does the same thing in one.
   */
  async reassignItems(
    auditId: string,
    itemIds: string[],
    assignedToUserId: string,
    secondCounterUserId: string
  ): Promise<{ assigned: number }> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items/assign`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ itemIds, assignedToUserId, secondCounterUserId }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to reassign items (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Get paginated audit items. Pass mine=true to get only items assigned to the caller.
   */
  async getAuditItems(
    auditId: string,
    page: number = 1,
    pageSize: number = 20,
    mine: boolean = false
  ): Promise<PaginatedResponse<StockAuditItem>> {
    try {
      const headers = await getAuthHeaders();
      const params = new URLSearchParams();
      params.append('page', page.toString());
      params.append('pageSize', pageSize.toString());
      if (mine) params.append('mine', 'true');

      const response = await fetch(`${BASE_URL}/${auditId}/items?${params.toString()}`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch audit items (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Get a single audit item
   */
  async getAuditItem(auditId: string, itemId: string): Promise<StockAuditItem> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items/${itemId}`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        if (response.status === 404) {
          throw new Error('Không tìm thấy dòng kiểm kê');
        }
        throw new Error(`Failed to fetch item (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Record a new count for an item (create audit item)
   */
  async recordCount(auditId: string, payload: AuditItemRequest): Promise<StockAuditItem> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items`, {
        method: 'POST',
        headers,
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to record count (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Update count for an audit item (including discrepancy reason).
   *
   * When photos are attached the request goes out as multipart/form-data; the server needs the
   * Content-Type header to stay unset so the browser adds the multipart boundary itself.
   */
  async updateCount(
    auditId: string,
    itemId: string,
    payload: UpdateCountRequest,
    images: File[] = []
  ): Promise<StockAuditItem> {
    try {
      const authHeaders = await getAuthHeaders();
      const hasImages = images.length > 0;

      let body: BodyInit;
      let headers: Record<string, string>;
      if (hasImages) {
        const form = new FormData();
        form.append('countedQty', String(payload.countedQty));
        if (payload.countedDamagedQty !== undefined) {
          form.append('countedDamagedQty', String(payload.countedDamagedQty));
        }
        if (payload.discrepancyReason !== undefined && payload.discrepancyReason !== null) {
          form.append('discrepancyReason', payload.discrepancyReason);
        }
        if (payload.lotItemId) form.append('lotItemId', payload.lotItemId);
        if (payload.newLotExpirationDate) {
          form.append('newLotExpirationDate', String(payload.newLotExpirationDate));
        }
        if (payload.newLotManufacturingDate) {
          form.append('newLotManufacturingDate', String(payload.newLotManufacturingDate));
        }
        for (const image of images) form.append('files', image);
        body = form;
        // The browser must set the multipart boundary itself, so the JSON Content-Type is left out.
        headers = { Authorization: authHeaders.Authorization };
      } else {
        body = JSON.stringify(payload);
        headers = authHeaders;
      }

      const response = await fetch(`${BASE_URL}/${auditId}/items/${itemId}`, {
        method: 'PATCH',
        headers,
        body,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to update count (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * The evidence photos of one counter's count, with fresh signed links.
   */
  async getAuditCountImages(
    auditId: string,
    itemId: string,
    countId: string
  ): Promise<AuditItemCountImage[]> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(
        `${BASE_URL}/${auditId}/items/${itemId}/counts/${countId}/images`,
        { method: 'GET', headers }
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to load count photos (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * The history of one row: what was counted each time the owner decided something.
   *
   * Only the owner may read it, so a staff member gets a 403 from the server.
   */
  async getAuditItemHistory(auditId: string, itemId: string): Promise<AuditItemHistory[]> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items/${itemId}/history`, {
        method: 'GET',
        headers,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to load the history of the row`);
      }

      return response.json();
    } catch (err) {
      handleApiError(err);
    }
  },

  /**
   * Submit audit item for approval (transitions to PENDING_APPROVAL)
   */
  async submitAuditItem(auditId: string, itemId: string): Promise<StockAuditItem> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items/${itemId}/submit`, {
        method: 'POST',
        headers,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to submit item (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Owner: approve a submitted item. The audit is applied automatically when it was the last one.
   * When the two counters disagreed, countSource picks whose number is official.
   */
  async approveAuditItem(
    auditId: string,
    itemId: string,
    countSource?: 'FIRST_COUNTER' | 'SECOND_COUNTER',
  ): Promise<ApproveItemResult> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items/${itemId}/approve`, {
        method: 'PATCH',
        headers,
        ...(countSource ? { body: JSON.stringify({ countSource }) } : {}),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to approve item (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Owner: reject a submitted item with a reason. It goes back to the employee for a recount.
   */
  async rejectAuditItem(auditId: string, itemId: string, reason: string): Promise<StockAuditItem> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items/${itemId}/reject`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ reason }),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to reject item (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Owner: the two counters disagree, so send the row back to both of them for another count.
   */
  async requestRecount(auditId: string, itemId: string, reason: string): Promise<StockAuditItem> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items/${itemId}/recount`, {
        method: 'PATCH',
        headers,
        body: JSON.stringify({ reason }),
      });

      if (!response.ok) {
        const error = await response.json();
        const failure = new Error(error.message || `Failed to request recount (${response.status})`);
        (failure as Error & { status?: number }).status = response.status;
        throw failure;
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Owner: start the counting of a draft. The SKUs are locked and the snapshot is taken here.
   */
  async startAudit(auditId: string): Promise<StockAudit> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/start`, {
        method: 'PATCH',
        headers,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to start audit (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Owner: cancel a running audit. The locked SKUs are freed again.
   */
  async cancelAudit(auditId: string): Promise<StockAudit> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/cancel`, {
        method: 'PATCH',
        headers,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to cancel audit (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Owner: delete a draft. A running audit can only be cancelled.
   */
  async deleteAudit(auditId: string): Promise<void> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}`, {
        method: 'DELETE',
        headers,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to delete audit (${response.status})`);
      }
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * The lot item a scanned label points at.
   *
   * The label holds the code of one lot item, which is exactly what an audit row points at.
   * So a scan names the product, the SKU and the lot in one go.
   */
  async getLotItemByBarcode(barcode: string): Promise<ScannedLotItem> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(
        `${apiBaseUrl}/inventory/lot-items/barcode/${encodeURIComponent(barcode)}`,
        { method: 'GET', headers }
      );

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to fetch lot item (${response.status})`);
      }

      return response.json();
    } catch (error) {
      handleApiError(error);
    }
  },

  /**
   * Owner: remove one row from a draft.
   */
  async deleteAuditItem(auditId: string, itemId: string): Promise<void> {
    try {
      const headers = await getAuthHeaders();
      const response = await fetch(`${BASE_URL}/${auditId}/items/${itemId}`, {
        method: 'DELETE',
        headers,
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || `Failed to delete audit item (${response.status})`);
      }
    } catch (error) {
      handleApiError(error);
    }
  },
};
