import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import type { MutationCtx, QueryCtx } from "./_generated/server";

// A blog will never have hundreds of topics, so one bounded read covers them all.
const MAX_CATEGORIES = 100;
export const CATEGORY_NAME_MAX = 40;

// Every category, A-Z. Used by the Create Blog form's dropdown.
export const list = query({
  args: {},
  handler: async (ctx) => {
    return await ctx.db.query("categories").withIndex("by_name").take(MAX_CATEGORIES);
  },
});

// The category with this exact name, or null.
export async function findCategory(ctx: QueryCtx, name: string) {
  return await ctx.db
    .query("categories")
    .withIndex("by_name", (q) => q.eq("name", name))
    .unique();
}

// Adds a category unless one with the same name (ignoring upper/lower case) exists.
// Returns the stored name either way, so "privacy" reuses the existing "Privacy".
export async function addCategory(ctx: MutationCtx, rawName: string) {
  const name = rawName.trim().replace(/\s+/g, " ");
  if (name.length < 2) throw new ConvexError("A category name needs at least 2 characters.");
  if (name.length > CATEGORY_NAME_MAX) {
    throw new ConvexError(`Keep the category name under ${CATEGORY_NAME_MAX} characters.`);
  }

  const all = await ctx.db.query("categories").withIndex("by_name").take(MAX_CATEGORIES);
  const same = all.find((c) => c.name.toLowerCase() === name.toLowerCase());
  if (same) return same.name;
  if (all.length >= MAX_CATEGORIES) {
    throw new ConvexError(`There can be at most ${MAX_CATEGORIES} categories.`);
  }

  await ctx.db.insert("categories", { name });
  return name;
}

// Admin Portal -> Create Blog -> "+ New category".
// SECURITY TODO: no login yet, same as blogs.create. Check for an admin once auth exists.
export const create = mutation({
  args: { name: v.string() },
  handler: async (ctx, args) => {
    return { name: await addCategory(ctx, args.name) };
  },
});
