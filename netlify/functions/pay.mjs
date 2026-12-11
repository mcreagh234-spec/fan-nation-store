export const config = { path: "/.netlify/functions/pay" };

const BUNDLES = {
  "1": { label: "Fan Nation NFL Mask — 1-Pack", qty: 1, cents: 7999 },
  "2": { label: "Fan Nation NFL Mask — 2-Pack", qty: 2, cents: 14398 },
  "3": { label: "Fan Nation NFL Mask — 3-Pack", qty: 3, cents: 20397 },
};
const CURRENCY = "USD";
const SQV = "2024-10-17";

export default async (req) => {
  const env = (process.env.SQUARE_ENV || "production").toLowerCase();
  const base = env === "sandbox" ? "https://connect.squareupsandbox.com" : "https://connect.squareup.com";
  const APP = process.env.SQUARE_APPLICATION_ID || "";
  const LOC = process.env.SQUARE_LOCATION_ID || "";
  const TOKEN = process.env.SQUARE_ACCESS_TOKEN || "";

  if (req.method === "GET") {
    return json({ applicationId: APP, locationId: LOC, env });
  }
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);

  try {
    const body = await req.json();
    const cart = body.cart || {};
    const b = BUNDLES[String(cart.bundle)] || BUNDLES["1"];
    const amount = b.cents; // re-priced server-side, never trust the browser total
    const sourceId = body.sourceId;
    const verificationToken = body.verificationToken;
    const c = body.customer || {};

    if (!sourceId) return json({ error: "Missing payment token." }, 400);
    if (!TOKEN || !LOC || !APP) return json({ error: "Store isn't configured for live payments yet." }, 500);

    const note = [cart.team, cart.size].filter(Boolean).join(" · ");
    const itemName = b.label + (note ? " — " + note : "");

    const orderRes = await fetch(`${base}/v2/orders`, {
      method: "POST", headers: hdr(TOKEN),
      body: JSON.stringify({
        idempotency_key: rid(),
        order: {
          location_id: LOC,
          line_items: [{ name: itemName, quantity: "1", base_price_money: { amount, currency: CURRENCY } }],
          fulfillments: [{
            type: "SHIPMENT", state: "PROPOSED",
            shipment_details: { recipient: {
              display_name: [c.first, c.last].filter(Boolean).join(" ") || "Customer",
              email_address: c.email || undefined,
              address: addr(c),
            } },
          }],
        },
      }),
    });
    const orderJson = await orderRes.json();
    if (!orderRes.ok) return json({ error: friendly(orderJson) }, 400);
    const orderId = orderJson.order && orderJson.order.id;

    const payRes = await fetch(`${base}/v2/payments`, {
      method: "POST", headers: hdr(TOKEN),
      body: JSON.stringify({
        idempotency_key: rid(),
        source_id: sourceId,
        verification_token: verificationToken || undefined,
        amount_money: { amount, currency: CURRENCY },
        order_id: orderId,
        location_id: LOC,
        buyer_email_address: c.email || undefined,
        note: "Fan Nation order",
      }),
    });
    const payJson = await payRes.json();
    if (!payRes.ok) return json({ error: friendly(payJson) }, 400);

    const pid = payJson.payment && payJson.payment.id;
    const ref = "FN-" + (pid ? pid.slice(-8).toUpperCase() : String(Date.now()).slice(-8));
    return json({ ok: true, ref });
  } catch (e) {
    return json({ error: "Something went wrong. Please try again." }, 500);
  }
};

function hdr(t) { return { "Square-Version": SQV, "Authorization": `Bearer ${t}`, "Content-Type": "application/json" }; }
function rid() { return (globalThis.crypto && crypto.randomUUID) ? crypto.randomUUID() : "k" + Date.now() + Math.random().toString(16).slice(2); }
function addr(c) {
  if (!c || !c.address) return undefined;
  return { address_line_1: c.address, locality: c.city || undefined, administrative_district_level_1: c.state || undefined, postal_code: c.zip || undefined, country: c.country || "US" };
}
function json(o, s = 200) { return new Response(JSON.stringify(o), { status: s, headers: { "Content-Type": "application/json" } }); }
function friendly(j) {
  const e = j && j.errors && j.errors[0];
  const code = e && e.code;
  const map = {
    CARD_DECLINED: "Your card was declined. Please try another card.",
    CVV_FAILURE: "The security code didn't match. Please check and retry.",
    ADDRESS_VERIFICATION_FAILURE: "The billing ZIP didn't match your card. Please check it.",
    EXPIRATION_FAILURE: "The card expiration date is invalid.",
    INSUFFICIENT_FUNDS: "The card has insufficient funds.",
    GENERIC_DECLINE: "Your card was declined. Please try another card.",
    INVALID_CARD: "That card number isn't valid.",
  };
  return (code && map[code]) || (e && e.detail) || "Payment could not be processed.";
}
