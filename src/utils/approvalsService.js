import { approvalsApi } from '../api/approvalsApi';
import {
  normalizeCreditRow,
  normalizeDiscountRow,
  normalizePendingCounts,
} from './approvalsModel';

const SEARCH_PAGE_SIZE = 100;
const SEARCH_MAX_PAGES = 20;

export function classifyApprovalsError(err, fallbackMessage = 'Request failed. Please try again.') {
  const status = err?.response?.status ?? err?.status ?? null;
  const data = err?.response?.data || err?.data || {};
  const code = data?.code || err?.code || null;
  const serverMessage =
    (typeof data?.message === 'string' && data.message.trim()) ||
    (typeof err?.message === 'string' && err.message.trim()) ||
    '';

  const normalized = new Error(serverMessage || fallbackMessage);
  normalized.status = status;
  normalized.code = code;

  if (status === 401) {
    normalized.userMessage = 'Your session expired. Sign in again to continue.';
  } else if (status === 403) {
    normalized.userMessage = 'Only store Administrators can manage approvals.';
  } else if (status === 404) {
    normalized.userMessage = 'This approval request is no longer available.';
  } else if (status === 409 || code === 'DRAFT_CHANGED') {
    normalized.userMessage =
      serverMessage || 'This bill draft changed after the request was created. Review the updated details.';
  } else if (status === 422 || code === 'CREDIT_HARD_BLOCK') {
    normalized.userMessage =
      serverMessage || 'Customer credit rules no longer allow approving this request.';
  } else if (status === 400) {
    normalized.userMessage = serverMessage || 'Check your input and try again.';
  } else if (!status) {
    normalized.userMessage = 'Could not reach the server. Check your connection and try again.';
  } else {
    normalized.userMessage = serverMessage || fallbackMessage;
  }

  return normalized;
}

function rowMatchesSearch(row, termLower) {
  if (!termLower) return true;
  const haystack = [row?.draft, row?.customer, row?.customerMobile, row?.customerCode]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
  return haystack.includes(termLower);
}

function sortByRequestedAtDesc(rows) {
  return [...rows].sort((a, b) => {
    const tA = a?.requestedAt ? new Date(a.requestedAt).getTime() : 0;
    const tB = b?.requestedAt ? new Date(b.requestedAt).getTime() : 0;
    if (tB !== tA) return tB - tA;
    return String(b?.id || '').localeCompare(String(a?.id || ''));
  });
}

function createStaffCacheKey(storeId, type, id) {
  return `${storeId}:${type}:${id}`;
}

/**
 * Creates a store-scoped Approvals service adapter around RetailA2Z_BE /api/approvals/*.
 * Handles full-collection search across pages, integer paise normalization, and post-decide verification.
 */
export function createApprovalsService({
  api = approvalsApi,
  timeZone = 'Asia/Kolkata',
  canDecide = true,
} = {}) {
  const staffCache = new Map();

  function rememberStaff(storeId, type, row) {
    if (!storeId || !row?.id || !row?.staff) return;
    staffCache.set(createStaffCacheKey(storeId, type, row.id), row.staff);
  }

  function getCachedStaff(storeId, type, id) {
    if (!storeId || !id) return '';
    return staffCache.get(createStaffCacheKey(storeId, type, id)) || '';
  }

  function normalizeDto(type, dto, storeId) {
    const id = String(dto?.id || dto?._id || '').trim();
    const fallbackStaff = getCachedStaff(storeId, type, id);
    const row =
      type === 'discount'
        ? normalizeDiscountRow(dto, storeId, { timeZone, fallbackStaff, canDecide })
        : normalizeCreditRow(dto, storeId, { timeZone, fallbackStaff, canDecide });
    rememberStaff(storeId, type, row);
    return row;
  }

  return {
    clearCache() {
      staffCache.clear();
    },

    async getPendingCounts({ storeId, signal } = {}) {
      if (!storeId) {
        throw classifyApprovalsError({ status: 400, message: 'Active store is required.' });
      }
      try {
        const res = await api.getPendingCounts({ signal });
        return normalizePendingCounts(res);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') throw err;
        throw classifyApprovalsError(err, 'Unable to load pending approval counts.');
      }
    },

    async list({
      storeId,
      type = 'discount',
      status = 'pending',
      search = '',
      page = 1,
      size = 15,
      signal,
    } = {}) {
      if (!storeId) {
        throw classifyApprovalsError({ status: 400, message: 'Active store is required.' });
      }

      const fetchPageFn = type === 'credit' ? api.listCreditOverrides : api.listDiscounts;
      const trimmedSearch = String(search || '').trim();
      const safePage = Math.max(1, Number(page) || 1);
      const safeSize = Math.max(1, Number(size) || 15);
      const apiStatus = status === 'all' ? 'all' : status;

      try {
        // When search is empty, use native server-side pagination directly.
        if (!trimmedSearch) {
          const res = await fetchPageFn(
            {
              page: safePage,
              limit: safeSize,
              status: apiStatus,
            },
            { signal }
          );
          const rawList = Array.isArray(res?.data) ? res.data : [];
          const rows = rawList.map((dto) => normalizeDto(type, dto, storeId));
          const serverTotal = res?.pagination?.total;
          const total =
            Number.isSafeInteger(serverTotal) && serverTotal >= rows.length
              ? serverTotal
              : rows.length;
          return {
            storeId: String(storeId),
            type,
            total,
            rows,
          };
        }

        // Backend list APIs do not support text search; scan all authorized pages before filtering/slicing.
        const termLower = trimmedSearch.toLowerCase();
        const collected = [];
        let pageCursor = 1;
        let hasMore = true;

        while (hasMore && pageCursor <= SEARCH_MAX_PAGES) {
          const res = await fetchPageFn(
            {
              page: pageCursor,
              limit: SEARCH_PAGE_SIZE,
              status: apiStatus,
            },
            { signal }
          );
          const rawList = Array.isArray(res?.data) ? res.data : [];
          for (const dto of rawList) {
            collected.push(normalizeDto(type, dto, storeId));
          }

          const pag = res?.pagination || {};
          const totalPages = Number(pag?.totalPages) || 1;
          hasMore =
            typeof pag?.hasNext === 'boolean'
              ? pag.hasNext
              : pageCursor < totalPages && rawList.length === SEARCH_PAGE_SIZE;
          pageCursor += 1;
        }

        const deduped = [];
        const seenIds = new Set();
        for (const item of sortByRequestedAtDesc(collected)) {
          if (item.id && !seenIds.has(item.id)) {
            seenIds.add(item.id);
            deduped.push(item);
          }
        }

        const filtered = deduped.filter((item) => rowMatchesSearch(item, termLower));
        const total = filtered.length;
        const maxPage = Math.max(1, Math.ceil(total / safeSize));
        const effectivePage = Math.min(safePage, maxPage);
        const start = (effectivePage - 1) * safeSize;
        const rows = filtered.slice(start, start + safeSize);

        return {
          storeId: String(storeId),
          type,
          total,
          rows,
        };
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') throw err;
        throw classifyApprovalsError(err, 'Unable to load approval requests.');
      }
    },

    async detail({ storeId, type, id, signal } = {}) {
      if (!storeId || !id) {
        throw classifyApprovalsError({ status: 400, message: 'Request reference is incomplete.' });
      }
      const fetchDetailFn = type === 'credit' ? api.getCreditOverrideById : api.getDiscountById;
      try {
        const res = await fetchDetailFn(id, { signal });
        const dto = res?.data;
        if (!dto || (!dto.id && !dto._id)) {
          throw classifyApprovalsError({ status: 404, message: 'Approval request not found.' });
        }
        return normalizeDto(type, dto, storeId);
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') throw err;
        throw classifyApprovalsError(err, 'Unable to load approval details.');
      }
    },

    async decide(commandPayload = {}) {
      const { storeId, type, id, decision, decisionReason, approvedAmountPaise, approvedPercent } =
        commandPayload;
      if (!storeId || !id) {
        throw classifyApprovalsError({ status: 400, message: 'Request reference is incomplete.' });
      }

      const body = { decision };
      if (decisionReason) {
        body.decisionReason = decisionReason;
      }
      if (type === 'discount' && decision === 'approved') {
        if (Number.isFinite(Number(approvedPercent)) && approvedAmountPaise === undefined) {
          body.approvedPercent = Number(approvedPercent);
        } else if (Number.isSafeInteger(approvedAmountPaise)) {
          body.approvedAmountPaise = approvedAmountPaise;
        }
      }

      const decideFn = type === 'credit' ? api.decideCreditOverride : api.decideDiscount;
      try {
        await decideFn(id, body);
      } catch (err) {
        throw classifyApprovalsError(err, 'Could not confirm the approval decision.');
      }

      // Backend /decide returns unpopulated doc; fetch latest normalized record to verify status & fields.
      try {
        return await this.detail({ storeId, type, id });
      } catch (err) {
        if (err?.name === 'CanceledError' || err?.code === 'ERR_CANCELED') throw err;
        throw classifyApprovalsError(err, 'Decision was sent, but status confirmation failed.');
      }
    },
  };
}

export default createApprovalsService;

