import { downloadFile } from './download.js';

/**
 * Download a lump sum invoice PDF, with or without the annex (the
 * per-invoice details on the following pages).
 */
export function downloadLumpSumInvoice(lumpSum, withAnnex) {
    return downloadFile(`/customers/lump-sum-invoices/${lumpSum.id}/pdf`, {
        fallbackName: `Fature-Permbledhese-${lumpSum.gen_id ?? lumpSum.id}${withAnnex ? '-me-shtojce' : ''}.pdf`,
        config: { params: { annex: withAnnex ? 1 : 0 } },
    });
}
