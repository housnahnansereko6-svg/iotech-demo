import { ConvexError, v } from "convex/values";
import { action, env } from "../_generated/server";
import type { ActionCtx } from "../_generated/server";
import type { Id } from "../_generated/dataModel";
import { internal } from "../_generated/api";
import { getCollectionStatusByTransactionId, makeCollection } from "./iotecPayApi";
import { getToken } from "./iotecPayToken";
import { friendlyFailureMessage } from "./friendlyErrors";
import { transactionStatusValidator } from "../schema";

type TransactionStatus = "pending" | "processing" | "completed" | "failed";

// If iotec still has no record of a request this long after we saved it, the request
// never reached them; mark it failed so the reader can try again.
const NEVER_SENT_AFTER_MS = 2 * 60 * 1000;

// Paywall -> "Pay via Mobile Money". Saves the attempt and asks iotec to prompt the
// reader's phone. The browser then polls checkCollectionStatus until it finishes.
export const initiateCollection = action({
  args: {
    blogId: v.id("blogs"),
    phoneNumber: v.string(),
    email: v.string(),
  },
  returns: v.object({
    transactionId: v.id("transactions"),
    status: transactionStatusValidator,
  }),
  handler: async (ctx, args): Promise<{ transactionId: Id<"transactions">; status: TransactionStatus }> => {
    const walletId = env.IOTEC_PAY_WALLET_ID;
    if (!walletId) throw new ConvexError("Payments are not configured yet.");

    // Reject bad provider credentials before saving a pending payment.
    try {
      await getToken();
    } catch (error) {
      console.error("iotecPay authentication failed:", error);
      throw new ConvexError("The payment service is unavailable right now. Please try again later.");
    }

    const transaction: {
      transactionId: Id<"transactions">;
      status: TransactionStatus;
      amount: number;
      currency: "ITX" | "UGX";
      payerPhoneNumber: string;
      shouldInitiate: boolean;
    } = await ctx.runMutation(internal.transactions.create, {
      blogId: args.blogId,
      phoneNumber: args.phoneNumber,
      email: args.email,
    });
    if (!transaction.shouldInitiate) {
      return { transactionId: transaction.transactionId, status: transaction.status };
    }

    try {
      const response = await makeCollection(
        walletId,
        transaction.transactionId,
        transaction.payerPhoneNumber,
        transaction.amount,
        transaction.currency,
        "Blog subscription",
      );

      if ("code" in response) {
        await ctx.runMutation(internal.transactions.update, {
          transactionId: transaction.transactionId,
          status: "failed",
          statusMessage: response.message,
        });
        throw new ConvexError(friendlyFailureMessage(response.message));
      }

      await ctx.runMutation(internal.transactions.update, {
        transactionId: transaction.transactionId,
        collectionId: response.id,
        status: "processing",
      });
      return { transactionId: transaction.transactionId, status: "processing" };
    } catch (error) {
      if (error instanceof ConvexError) throw error;
      // A lost response may still mean the phone was prompted, so keep the attempt open;
      // checkCollectionStatus will find out what happened.
      const reason = error instanceof Error ? error.message : "Unknown payment provider error";
      console.error("iotecPay collection initiation failed:", reason);
      throw new ConvexError(
        "We couldn't confirm the payment request. If you approved a prompt on your phone, use “Returning Reader” with your email to check it before paying again.",
      );
    }
  },
});

// Asks iotec how a payment is going and saves the answer. Safe to call repeatedly.
async function syncCollectionStatus(
  ctx: ActionCtx,
  args: { transactionId: Id<"transactions"> },
): Promise<{ status: TransactionStatus; message?: string }> {
    const transaction: {
      createdAt: number;
      amount: number;
      currency: "UGX" | "ITX";
      status: TransactionStatus;
      statusMessage?: string;
      externalId?: string;
    } | null = await ctx.runQuery(internal.transactions.getById, { id: args.transactionId });

    if (!transaction) throw new ConvexError("Payment attempt not found.");
    if (transaction.status === "completed" || transaction.status === "failed") {
      return {
        status: transaction.status,
        message: transaction.status === "failed" ? friendlyFailureMessage(transaction.statusMessage) : undefined,
      };
    }

    const collection = await getCollectionStatusByTransactionId(args.transactionId);
    if (collection === null) {
      // iotec has never heard of it. Give an in-flight request time to land first.
      if (transaction.externalId || Date.now() - transaction.createdAt < NEVER_SENT_AFTER_MS) {
        return { status: transaction.status };
      }
      const message = "The payment request never reached iotecPay. No money was taken.";
      await ctx.runMutation(internal.transactions.update, {
        transactionId: args.transactionId,
        status: "failed",
        statusMessage: message,
      });
      return { status: "failed", message: friendlyFailureMessage(message) };
    }

    // Make sure this really is our payment, for the right amount, into our wallet.
    if (
      collection.externalId !== args.transactionId ||
      !collection.id ||
      collection.amount !== transaction.amount ||
      collection.currency !== transaction.currency ||
      (collection.walletId ?? collection.wallet?.id) !== env.IOTEC_PAY_WALLET_ID
    ) {
      throw new ConvexError("Payment provider returned mismatched collection details.");
    }
    if (collection.status !== "Success" && collection.status !== "Failed") {
      return { status: "processing" };
    }
    const status = collection.status === "Success" ? "completed" : "failed";

    await ctx.runMutation(internal.transactions.update, {
      transactionId: args.transactionId,
      collectionId: collection.id,
      status,
      statusMessage: collection.statusMessage ?? undefined,
    });
    return {
      status,
      message: status === "failed" ? friendlyFailureMessage(collection.statusMessage) : undefined,
    };
}

// The paywall polls this while the reader approves the prompt on their phone.
export const checkCollectionStatus = action({
  args: { transactionId: v.id("transactions") },
  returns: v.object({
    status: transactionStatusValidator,
    message: v.optional(v.string()),
  }),
  handler: async (ctx, args) => await syncCollectionStatus(ctx, args),
});

// Paywall -> "Returning Reader". Returns the access key (the paid transaction's id) if
// this email has paid for this post, otherwise null.
// Note: anyone who knows a buyer's email can restore their access to that post.
export const restoreAccess = action({
  args: { blogId: v.id("blogs"), email: v.string() },
  returns: v.union(v.null(), v.id("transactions")),
  handler: async (ctx, args): Promise<Id<"transactions"> | null> => {
    const transaction: { transactionId: Id<"transactions">; status: TransactionStatus } | null =
      await ctx.runQuery(internal.transactions.getBySubscriptionEmail, args);
    if (!transaction) return null;
    if (transaction.status === "completed") return transaction.transactionId;

    // Still open: ask iotec whether it has gone through since.
    const result = await syncCollectionStatus(ctx, { transactionId: transaction.transactionId });
    return result.status === "completed" ? transaction.transactionId : null;
  },
});
