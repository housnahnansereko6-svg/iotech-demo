import { defineApp } from "convex/server";
import { v } from "convex/values";

// Typed environment variables, read in functions as `env.X` from "./_generated/server".
// Set them on the Convex deployment (Dashboard -> Settings -> Environment Variables,
// or `npx convex env set NAME value`). Never put these in a VITE_ variable.
export default defineApp({
  env: {
    // Required. client_id / client_secret are emailed to you when you sign up at pay.iotec.io.
    IOTEC_AUTH_CLIENT_ID: v.optional(v.string()),
    IOTEC_AUTH_CLIENT_SECRET: v.optional(v.string()),
    // Required. Your wallet's id, from its details page on pay.iotec.io.
    IOTEC_PAY_WALLET_ID: v.optional(v.string()),
    // Required. ITX = iotec's test currency (no real money); UGX = real Ugandan shillings.
    IOTEC_PAY_CURRENCY: v.optional(v.union(v.literal("ITX"), v.literal("UGX"))),

    // Optional overrides; the defaults are the URLs in iotec's API docs.
    IOTEC_PAY_BASE_URL: v.optional(v.string()), // default https://pay.iotec.io/api
    IOTEC_AUTH_TOKEN_URL: v.optional(v.string()), // default https://id.iotec.io/connect/token
  },
});
