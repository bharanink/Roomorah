/**
 * Razorpay Standard Checkout browser loader & local sandbox detection helper.
 * Loads `https://checkout.razorpay.com/v1/checkout.js` ONLY when real Razorpay keys
 * are configured on the backend; falls back gracefully when offline or in local sandbox mode.
 */

export interface RazorpaySuccessResponse {
  razorpay_payment_id: string;
  razorpay_order_id: string;
  razorpay_signature: string;
}

interface RazorpayPopupOptions {
  key: string;
  amount: number;
  currency: string;
  name: string;
  description: string;
  order_id: string;
  handler: (response: RazorpaySuccessResponse) => void;
  modal?: {
    ondismiss?: () => void;
  };
  theme?: {
    color?: string;
  };
}

declare global {
  interface Window {
    Razorpay?: new (options: RazorpayPopupOptions) => { open: () => void };
  }
}

export function isLocalSandboxOrder(
  keyId: string | null | undefined,
  gatewayOrderId: string | null | undefined,
): boolean {
  if (!keyId || keyId === 'rzp_test_roomorah_sandbox') return true;
  if (gatewayOrderId && gatewayOrderId.startsWith('order_test_')) return true;
  return false;
}

function loadRazorpayCheckoutScript(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (window.Razorpay) return Promise.resolve(true);

  return new Promise((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://checkout.razorpay.com/v1/checkout.js"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(Boolean(window.Razorpay)), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://checkout.razorpay.com/v1/checkout.js';
    script.async = true;
    script.onload = () => resolve(Boolean(window.Razorpay));
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });
}

export async function openRazorpayStandardPopup(params: {
  keyId: string;
  amountPaise: number;
  currency?: string;
  orderId: string;
  title: string;
  description: string;
  onSuccess: (response: RazorpaySuccessResponse) => void;
  onDismiss?: () => void;
}): Promise<boolean> {
  const loaded = await loadRazorpayCheckoutScript();
  if (!loaded || !window.Razorpay) {
    return false;
  }

  const rzp = new window.Razorpay({
    key: params.keyId,
    amount: params.amountPaise,
    currency: params.currency ?? 'INR',
    name: params.title,
    description: params.description,
    order_id: params.orderId,
    handler: params.onSuccess,
    modal: {
      ondismiss: params.onDismiss,
    },
    theme: {
      color: '#4F46E5',
    },
  });
  rzp.open();
  return true;
}
