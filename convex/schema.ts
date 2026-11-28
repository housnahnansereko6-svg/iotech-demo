import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// Only "published" posts are shown on the website.
export const blogStatusValidator = v.union(
    v.literal("draft"),
    v.literal("published"),
    v.literal("archived"),
);

// "free" -> anyone can read the whole post.
// "paid" -> readers see previewContentHtml until they pay `price`.
export const subscriptionModeValidator = v.union(
    v.literal("free"),
    v.literal("paid"),
);

// "subscription" = a reader paying to unlock one post. "withdrawal" is reserved for
// moving money out of the wallet later.
export const transactionTypeValidator = v.union(
    v.literal("subscription"),
    v.literal("withdrawal"),
);

// pending    -> saved, the payment request hasn't been confirmed as sent to iotec yet
// processing -> iotec sent the prompt to the reader's phone; waiting for their PIN
// completed  -> paid; the reader can read the full post
// failed     -> declined, timed out or rejected
export const transactionStatusValidator = v.union(
    v.literal("pending"),
    v.literal("processing"),
    v.literal("failed"),
    v.literal("completed"),
);

// ITX is iotec's test currency (staging); UGX is real money.
export const currencyValidator = v.union(v.literal("UGX"), v.literal("ITX"));

export default defineSchema({
    tasks: defineTable({
        text: v.string(),
        isCompleted: v.boolean(),
    }),

    // The topics a post can be filed under. Admins add new ones from the Create Blog form.
    categories: defineTable({
        name: v.string(), // shown on the site, e.g. "AI Security"
    })
        // Look up a category by name, and list them A-Z.
        .index("by_name", ["name"]),

    // One document = one payment attempt (Mobile Money via iotecPay).
    transactions: defineTable({
        blogId: v.id("blogs"),
        amount: v.number(),
        currency: currencyValidator,
        payerEmail: v.string(), // lowercased; used to restore access later
        payerPhoneNumber: v.string(), // as sent to iotec, e.g. "256772123456"
        payerName: v.optional(v.string()),
        externalId: v.optional(v.string()), // iotec's collection id
        status: transactionStatusValidator,
        statusMessage: v.optional(v.string()), // iotec's reason, e.g. why it failed
        transactionType: transactionTypeValidator,
    })
        // "Has this reader already paid for (or started paying for) this post?"
        .index("by_blogId_and_payerEmail_and_status_and_transactionType", [
            "blogId",
            "payerEmail",
            "status",
            "transactionType",
        ]),

    // One document = one blog post.
    blogs: defineTable({
        slug: v.string(), // used in the address: /blog?id=<slug>
        title: v.string(),
        subtitle: v.string(),
        excerpt: v.string(), // the short teaser shown on the card
        previewContentHtml: v.string(), // what non-paying readers see of a paid post
        fullContentHtml: v.string(), // the whole article; never sent for a locked post
        category: v.string(), // the name of a row in `categories`
        tags: v.optional(v.array(v.string())),
        readTime: v.string(), // e.g. "4 min read"
        wordCount: v.number(),
        status: blogStatusValidator,
        subscriptionMode: subscriptionModeValidator,
        price: v.object({
            amount: v.number(), // 0 for free posts
            currency: v.string(), // e.g. "UGX"
        }),
        coverImageStorageId: v.optional(v.id("_storage")), // an uploaded cover
        coverImageUrl: v.optional(v.string()), // or a plain URL / public path
        coverImageData: v.object({
            alt: v.string(),
            caption: v.string(),
            fileName: v.optional(v.string()),
            fileSize: v.optional(v.number()),
            dimensions: v.optional(v.string()),
        }),
        author: v.optional(
            v.object({
                id: v.string(),
                name: v.string(),
                role: v.string(),
            }),
        ),
        updatedAt: v.number(), // ms since epoch
    })
        // Find one post by its slug (Blog Details page).
        .index("by_slug", ["slug"])
        // Published posts, newest first (Landing page).
        .index("by_status_and_updatedAt", ["status", "updatedAt"])
        // Every post, newest first (Admin Portal -> Blogs).
        .index("by_updatedAt", ["updatedAt"]),
});
