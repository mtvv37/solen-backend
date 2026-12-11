// GET /health: liveness for the host (no database call, no secrets).
export const loader = () => Response.json({ ok: true, service: "solen-shopify" });
