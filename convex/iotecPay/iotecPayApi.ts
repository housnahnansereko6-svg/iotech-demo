import type { Collection, ErrorResponse } from "./iotecPayTypes";
import { getToken } from "./iotecPayToken";
import { env } from "../_generated/server";

// iotec's API, from their docs. Override with IOTEC_PAY_BASE_URL if they give you another one.
const DEFAULT_BASE_URL = "https://pay.iotec.io/api";

function baseUrl(): string {
  return (env.IOTEC_PAY_BASE_URL ?? DEFAULT_BASE_URL).replace(/\/$/, "");
}

// Asks iotec to send a Mobile Money prompt to `payer`'s phone.
// Returns iotec's collection id, or { code, message } when iotec refused the request outright.
// Throws when we can't tell whether iotec got it (server error, timeout, rate limit), so the
// caller keeps the attempt open and checks its status later instead of charging twice.
export const makeCollection = async (
  walletId: string,
  transactionId: string,
  payer: string,
  amount: number,
  currency: string,
  memo?: string,
): Promise<{ id: string } | ErrorResponse> => {
  const token = await getToken();

  const response = await fetch(`${baseUrl()}/collections/collect`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      category: "MobileMoney",
      walletId,
      externalId: transactionId, // our transaction id, so we can look it up later
      payer,
      payerNote: memo,
      amount,
      currency,
    }),
  });

  const responseData: unknown = await response.json().catch(() => null);
  const data = responseData && typeof responseData === "object" ? responseData : null;
  const providerMessage =
    data && "message" in data && typeof data.message === "string" ? data.message.slice(0, 300) : null;

  if (!response.ok) {
    const message = providerMessage
      ? `iotecPay rejected the payment (HTTP ${response.status}): ${providerMessage}`
      : `iotecPay rejected the payment (HTTP ${response.status}).`;
    // Server failures, rate limits and duplicate references may have reached the
    // provider; leave those attempts open for status verification.
    if (response.status >= 500 || response.status === 429 || response.status === 409) {
      throw new Error(message);
    }
    return { code: `HTTP_${response.status}`, message };
  }
  if (data && "code" in data && "message" in data && typeof data.code === "string" && providerMessage) {
    return { code: data.code, message: providerMessage };
  }
  if (!data || !("id" in data) || typeof data.id !== "string") {
    throw new Error("iotecPay returned a collection response without an ID.");
  }
  return { id: data.id };
};

// Looks up a collection by OUR transaction id. Returns null when iotec has no such
// collection (404), i.e. the payment request never reached them.
export const getCollectionStatusByTransactionId = async (
  transactionId: string,
): Promise<Collection | null> => {
  const token = await getToken();

  const response = await fetch(
    `${baseUrl()}/collections/external-id/${encodeURIComponent(transactionId)}`,
    {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json",
      },
    },
  );

  if (response.status === 404) return null;
  if (!response.ok) {
    throw new Error(`Failed to check collection status (${response.status})`);
  }
  const data: unknown = await response.json();
  if (
    !data ||
    typeof data !== "object" ||
    !("externalId" in data) ||
    !("status" in data) ||
    !("amount" in data) ||
    !("currency" in data) ||
    (!("walletId" in data) && !("wallet" in data))
  ) {
    throw new Error("Invalid collection status response");
  }
  return data as Collection;
};
