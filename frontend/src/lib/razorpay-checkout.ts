type Result = { razorpay_payment_id: string; razorpay_order_id: string; razorpay_signature: string };
type Checkout = { open: () => void };
declare global {
  interface Window {
    Razorpay?: new (options: Record<string, unknown>) => Checkout;
  }
}

let loading: Promise<void> | null = null;
function loadScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  loading ??= new Promise((resolve, reject) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.onload = () => resolve();
    script.onerror = () => {
      loading = null;
      script.remove();
      reject(new Error("The payment page could not open. Check your internet and try again."));
    };
    document.head.append(script);
  });
  return loading;
}

/** Opens Razorpay. Resolves with its answer, or null when the person closes it. */
export async function openCheckout(order: { orderId: string; keyId: string; amount: number; currency: string }, about: { name: string; description: string }): Promise<Result | null> {
  await loadScript();
  return new Promise((resolve) => {
    new window.Razorpay!({
      key: order.keyId,
      order_id: order.orderId,
      amount: order.amount,
      currency: order.currency,
      ...about,
      handler: (result: Result) => resolve(result),
      modal: { ondismiss: () => resolve(null) },
    }).open();
  });
}
