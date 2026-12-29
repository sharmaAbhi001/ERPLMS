export function printBillingInvoice(data: {
  invoiceNumber: string;
  amount: number;
  status: string;
  planName: string;
  organizationName?: string | null;
  billingName?: string | null;
  paidAt?: string | null;
  dueAt?: string | null;
}) {
  const escape = (s: string) =>
    s
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");

  const html = `<!doctype html><html><head><title>${escape(data.invoiceNumber)}</title>
<style>
body{font-family:Georgia,serif;padding:40px;color:#111;max-width:720px;margin:0 auto}
h1{margin:0 0 8px}table{width:100%;border-collapse:collapse;margin-top:24px}
td,th{border-bottom:1px solid #ddd;padding:10px 0;text-align:left}
.muted{color:#666;font-size:14px}.amt{font-size:28px;font-weight:700}
.badge{display:inline-block;padding:2px 8px;border:1px solid #ccc;border-radius:999px;font-size:12px;text-transform:uppercase}
</style></head><body>
<p class="muted">ERPLMS Platform Invoice</p>
<h1>${escape(data.invoiceNumber)}</h1>
<p class="badge">${escape(data.status)}</p>
<p class="muted">${escape(data.organizationName || "")}</p>
<p class="amt">₹${data.amount.toLocaleString("en-IN")}</p>
<table>
<tr><th>Plan</th><td>${escape(data.planName)}</td></tr>
<tr><th>Billed to</th><td>${escape(data.billingName || "—")}</td></tr>
<tr><th>Due</th><td>${data.dueAt ? escape(new Date(data.dueAt).toLocaleString()) : "—"}</td></tr>
<tr><th>Paid</th><td>${data.paidAt ? escape(new Date(data.paidAt).toLocaleString()) : "—"}</td></tr>
</table>
<p class="muted" style="margin-top:48px">This is a tax invoice draft for subscription services. GST fields can be added when e-invoicing is enabled.</p>
</body></html>`;

  const w = window.open("", "_blank");
  if (!w) return;
  w.document.write(html);
  w.document.close();
  w.print();
}
