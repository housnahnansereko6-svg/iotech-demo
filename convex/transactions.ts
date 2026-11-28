import { ConvexError, v } from "convex/values";
import { env, internalMutation, internalQuery, query } from "./_generated/server";
import type { QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { currencyValidator, transactionStatusValidator } from "./schema";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// iotec's staging numbers: 011177777X succeed, 011177799X fail, 011177778X / 011177779X stay pending.
const ITX_TEST_NUMBER = /^0111777(77|99|78|79)[0-9]$/;
// A real Ugandan mobile number, written locally: 07XXXXXXXX.
const UG_MOBILE_NUMBER = /^07[0-9]{8}$/;
// iotec won't collect less than this.
const MIN_AMOUNT = 500;

// Readers' open payments are looked up in this order: a finished payment wins, then one
// that is waiting for the reader's PIN, then one we haven't confirmed sending yet.
const ACTIVE_STATUSES = ["completed", "processing", "pending"] as const;

function normalizeEmail(raw: string) {
  const email = raw.trim().toLowerCase();
  if (email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw new ConvexError("Enter a valid email address.");
  }
  return email;
}

// This reader's most relevant subscription to this post (see ACTIVE_STATUSES), or null.
async function findActiveSubscription(ctx: QueryCtx, blogId: Id<"blogs">, email: string) {
  for (const status of ACTIVE_STATUSES) {
    const found = await ctx.db
      .query("transactions")
      .withIndex("by_blogId_and_payerEmail_and_status_and_transactionType", (q) =>
        q
          .eq("blogId", blogId)
          .eq("payerEmail", email)
          .eq("status", status)
          .eq("transactionType", "subscription"),
      )
      .first();
    if (found) return found;
  }
  return null;
}

// Step 1 of a payment: save the attempt. If this reader already has an open or finished
// payment for this post, return that instead (shouldInitiate: false) so they're never
// charged twice. Called by iotecPayActions.initiateCollection.
export const create = internalMutation({
  args: {
    blogId: v.id("blogs"),
    email: v.string(),
    phoneNumber: v.string(),
  },
  returns: v.object({
    transactionId: v.id("transactions"),
    status: transactionStatusValidator,
    amount: v.number(),
    currency: currencyValidator,
    payerPhoneNumber: v.string(),
    shouldInitiate: v.boolean(),
  }),
  handler: async (ctx, args) => {
    const email = normalizeEmail(args.email);

    const currency = env.IOTEC_PAY_CURRENCY;
    if (!currency) throw new ConvexError("Payments are not configured yet.");

    const digits = args.phoneNumber.replace(/\D/g, "");
    const validNumber = currency === "ITX" ? ITX_TEST_NUMBER.test(digits) : UG_MOBILE_NUMBER.test(digits);
    if (!validNumber) {
      throw new ConvexError(
        currency === "ITX"
          ? "Use an iotecPay test number, e.g. 0111777770."
          : "Enter a Ugandan Mobile Money number like 0772123456.",
      );
    }

    const blog = await ctx.db.get("blogs", args.blogId);
    if (!blog || blog.status !== "published" || blog.subscriptionMode !== "paid") {
      throw new ConvexError("This post isn't available for purchase.");
    }
    if (!Number.isFinite(blog.price.amount) || blog.price.amount < MIN_AMOUNT) {
      throw new ConvexError("This post doesn't have a valid price.");
    }

    const existing = await findActiveSubscription(ctx, args.blogId, email);
    if (existing) {
      return {
        transactionId: existing._id,
        status: existing.status,
        amount: existing.amount,
        currency: existing.currency,
        payerPhoneNumber: existing.payerPhoneNumber,
        shouldInitiate: false,
      };
    }

    // Test numbers go to iotec as typed; real ones in international form (2567XXXXXXXX).
    const payerPhoneNumber = currency === "ITX" ? digits : `256${digits.slice(1)}`;
    const transactionId = await ctx.db.insert("transactions", {
      blogId: args.blogId,
      amount: blog.price.amount,
      currency,
      payerEmail: email,
      payerPhoneNumber,
      transactionType: "subscription",
      status: "pending",
    });

    return {
      transactionId,
      status: "pending" as const,
      amount: blog.price.amount,
      currency,
      payerPhoneNumber,
      shouldInitiate: true,
    };
  },
});

export const getById = internalQuery({
  args: { id: v.id("transactions") },
  returns: v.union(
    v.null(),
    v.object({
      createdAt: v.number(),
      amount: v.number(),
      currency: currencyValidator,
      status: transactionStatusValidator,
      statusMessage: v.optional(v.string()),
      externalId: v.optional(v.string()),
    }),
  ),
  handler: async (ctx, args) => {
    const transaction = await ctx.db.get("transactions", args.id);
    if (!transaction || transaction.transactionType !== "subscription") return null;
    return {
      createdAt: transaction._creationTime,
      amount: transaction.amount,
      currency: transaction.currency,
      status: transaction.status,
      statusMessage: transaction.statusMessage,
      externalId: transaction.externalId,
    };
  },
});

// "Returning reader" lookup: this email's payment for this post, if any.
export const getBySubscriptionEmail = internalQuery({
  args: { email: v.string(), blogId: v.id("blogs") },
  returns: v.union(
    v.null(),
    v.object({ transactionId: v.id("transactions"), status: transactionStatusValidator }),
  ),
  handler: async (ctx, args) => {
    const found = await findActiveSubscription(ctx, args.blogId, normalizeEmail(args.email));
    return found ? { transactionId: found._id, status: found.status } : null;
  },
});

// Records what iotec told us. Finished payments (completed / failed) never change again.
export const update = internalMutation({
  args: {
    transactionId: v.id("transactions"),
    collectionId: v.optional(v.string()),
    status: v.optional(transactionStatusValidator),
    statusMessage: v.optional(v.string()),
  },
  returns: v.null(),
  handler: async (ctx, args) => {
    const transaction = await ctx.db.get("transactions", args.transactionId);
    if (!transaction || transaction.transactionType !== "subscription") {
      throw new ConvexError("Payment attempt not found.");
    }
    if (transaction.status === "completed" || transaction.status === "failed") return null;
    if (transaction.externalId && args.collectionId && transaction.externalId !== args.collectionId) {
      throw new ConvexError("Payment provider returned a different collection ID.");
    }
    await ctx.db.patch("transactions", args.transactionId, {
      ...(args.collectionId ? { externalId: args.collectionId } : {}),
      ...(args.status ? { status: args.status } : {}),
      ...(args.statusMessage !== undefined ? { statusMessage: args.statusMessage } : {}),
    });
    return null;
  },
});

// ---------------------------------------------------------------------------
// Admin Portal -> Transactions.
// SECURITY TODO: no login yet, same as the blog admin functions. This returns readers'
// emails and phone numbers, so it must check for an admin as soon as auth exists.
// ---------------------------------------------------------------------------

// The most recent payment attempts, newest first, each with its post's title.
// .take() keeps it bounded; switch to pagination when there are more.
export const listForAdmin = query({
  args: {},
  handler: async (ctx) => {
    const transactions = await ctx.db.query("transactions").order("desc").take(500);

    // Several payments usually share a post, so fetch each post once.
    const blogs = new Map<Id<"blogs">, Doc<"blogs"> | null>();
    for (const t of transactions) {
      if (!blogs.has(t.blogId)) blogs.set(t.blogId, await ctx.db.get("blogs", t.blogId));
    }

    return transactions.map((t) => {
      const blog = blogs.get(t.blogId) ?? null;
      return {
        ...t,
        blogTitle: blog?.title ?? null, // null if the post was deleted
        blogSlug: blog?.slug ?? null,
      };
    });
  },
});
