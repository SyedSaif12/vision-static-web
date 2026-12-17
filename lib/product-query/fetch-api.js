import "server-only";
import { unstable_cache } from "next/cache";
import { headers } from "next/headers";
import { cache } from "react";
import { internalHeaders } from "../internal-api";
import { DEFAULT_LIMIT, hrefFor, toApiParams } from "./query";

export const API_URL =
  process.env.NEXT_PUBLIC_SERVER_LINK ?? "http://localhost:1650";

export const INSTALLMENT_API_URL = process.env.NEXT_PUBLIC_BANK_RATE_URL;

const EMPTY_FILTERS = { categories: [], brands: [], filters: {}, price: null };

/**
 * Key plus the visitor's IP, so the API rate-limits per visitor, not per storefront server.
 * nginx sets x-real-ip, so a visitor cannot forge it; the API trusts x-visitor-ip only together with the key.
 * Reads request headers, which makes the route dynamic: ask for it only from /products, never from static/ISR pages (the home shelves use getProducts too).
 */
async function visitorHeaders() {
  const ip = (await headers()).get("x-real-ip");
  return ip && internalHeaders["x-internal-api-key"]
    ? { ...internalHeaders, "x-visitor-ip": ip }
    : internalHeaders;
}

/**
 * One retry after a short pause when the API answers 429/5xx, times out or the connection drops.
 * The abort signal also stops Next from re-serving the first (failed) response to the retry,
 * which it does for identical GET fetches within one render.
 */
async function fetchWithRetry(url, init) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(10_000) });
      if (attempt || (res.status !== 429 && res.status < 500)) return res;
    } catch (error) {
      if (attempt) throw error;
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
}

/**
 * Catalog call with one cache entry shared by every visitor.
 * The visitor IP is read here, outside unstable_cache, and only travels in the request header,
 * so it decides whose rate-limit bucket a cache miss counts against but never splits the cache.
 * Returns { status, body } for 200 and 404; any other status throws and is not cached.
 */
async function fetchShared(label, url, init, options, perVisitor) {
  const headers = {
    accept: "*/*",
    ...(perVisitor ? await visitorHeaders() : internalHeaders),
  };
  return unstable_cache(
    async () => {
      const res = await fetchWithRetry(url, { ...init, headers, cache: "no-store" });
      if (res.status === 404) return { status: 404, body: null };
      if (!res.ok) throw new Error(`${label} request failed (${res.status})`);
      return { status: res.status, body: await res.json() };
    },
    [init.method ?? "GET", url],
    options,
  )();
}

export const getFilters = cache(async (category, subCategory) => {
  if (!category && !subCategory) return EMPTY_FILTERS;
  // const empty = { filters: {}, price: null };
  // if (!category) return empty;

  const params = new URLSearchParams({ showBrands: "true" });
  if (category) params.set("category", category);
  if (subCategory) params.set("subCategory", subCategory);

  const { status, body } = await fetchShared(
    "Filters",
    `${API_URL}/api/products/filters?${params}`,
    { method: "POST" },
    { revalidate: 120 },
    true,
  );
  // category / subCategory does not exist  -> 404
  if (status === 404) return { ...EMPTY_FILTERS, notFound: true };

  return normalizeFilters(body);
});

function normalizeFilters(data) {
  const filters = {};
  // khali hone par backend {} ki jagah [] bhejta hai, aur kabhi "" key bhi
  if (data?.filters && !Array.isArray(data.filters)) {
    for (const [key, options] of Object.entries(data.filters)) {
      if (key && Array.isArray(options) && options.length)
        filters[key] = options;
    }
  }

  const [min, max] = Array.isArray(data?.price) ? data.price : [];

  return {
    categories: Array.isArray(data?.categories) ? data.categories : [],
    brands: Array.isArray(data?.brands) ? data.brands : [],
    filters,
    // [0, 0] ka matlab "range maloom nahi", placeholder me "0 - 0" na dikhe
    price:
      Number.isFinite(min) && Number.isFinite(max) && max > 0
        ? [min, max]
        : null,
  };
}

export const obj = (v) => (v && typeof v === "object" ? v : {});
export const str = (v) =>
  typeof v === "string" && v.trim() && v.trim() !== "-" ? v.trim() : null;
export const num = (v) =>
  typeof v === "number" && Number.isFinite(v) ? v : null;

const MAX_SPECS = 4;
const SPEC_SKIP_KEYS = new Set(["brand"]);

function pickSpecs(attrs) {
  const out = [];
  for (const [key, value] of Object.entries(attrs)) {
    if (out.length >= MAX_SPECS) break;
    if (SPEC_SKIP_KEYS.has(key)) continue;
    const text = typeof value === "number" ? String(value) : str(value);
    if (text) out.push(text);
  }
  return out;
}

function pickImage(raw) {
  const first = Array.isArray(raw.image) ? raw.image[0] : raw.image;
  if (typeof first === "string") return first;
  return str(obj(first).fileUrl);
}

function pickAlt(raw) {
  const first = Array.isArray(raw.image) ? raw.image[0] : raw.image;
  if (typeof first === "string") return first;
  return str(obj(first)?.alt) ?? raw?.productTitle;
}

function pickStock(raw) {
  // 1. Inventory tracking enabled hai
  if (raw.stockQuantity !== null && raw.stockQuantity !== undefined) {
    return Number(raw.stockQuantity) > 0 ? "in_stock" : "out_stock";
  }

  // 2. Inventory tracking disabled hai
  if (raw.isComingSoon === true) {
    return "coming_soon";
  }

  // 3. Admin ka manually selected status
  switch (raw.status) {
    case "in_stock":
      return "in_stock";

    case "out_stock":
      return "out_stock";

    case "on_order":
      return "on_order";

    case "discontinued":
    case "discontinue": // legacy value, until the data migration has run
      return "discontinued";

    case "coming_soon":
      return "coming_soon";

    default:
      return "out_stock";
  }
}

export function normalizeSection(raw) {
  const id = str(raw.id);
  const heading = str(raw.heading);
  const mainDesc = str(raw?.mainDesc);
  const categoryName = str(obj(raw.category).name);
  const subCategoryName = str(obj(raw.subCategory).name);
  if (!id || !heading || !categoryName || !subCategoryName) return null;

  const products = Array.isArray(raw.products)
    ? raw.products.map(normalizeProduct)
    : [];

  if (!products.length) return null;

  return {
    id,
    heading,
    mainDesc,
    slug: str(raw.slug) ?? heading.toLowerCase(),
    description: str(raw.description),
    bgColor: str(raw.bgColor),
    checkBoxText: Array.isArray(raw.checkBoxText)
      ? raw.checkBoxText.map(str).filter((t) => Boolean(t))
      : [],
    category: {
      id: str(obj(raw.category).id) ?? categoryName,
      name: categoryName,
    },
    subCategory: {
      id: str(obj(raw.subCategory).id) ?? subCategoryName,
      name: subCategoryName,
    },
    products,
  };
}

function normalizeChips(root) {
  const chip = obj(root.data).chip;
  if (!Array.isArray(chip)) return [];
  return chip
    .map((c) => ({
      id: c?.id?.$oid ?? str(c?.id) ?? c?.title,
      label: str(c?.title),
      count: num(c?.count) ?? 0,
    }))
    .filter((c) => c.label);
}

export function normalizeProduct(raw) {
  const attrs = obj(raw.attributes);
  const price = num(raw.price) ?? 0;
  const oldPrice = num(raw.oldPrice);
  const stockQuantity = num(raw.stockQuantity);

  return {
    id: str(raw.id) ?? str(raw._id) ?? "",
    slug: str(raw.slug) ?? str(raw.id) ?? "",
    name: str(raw.productTitle) ?? "Untitled product",
    brand: str(attrs.brand),
    image: pickImage(raw),
    alt: pickAlt(raw),
    tag: str(raw?.tag) ?? "",
    type: str(raw?.type) ?? "",
    price,
    oldPrice: oldPrice && oldPrice > price ? oldPrice : null,
    stockQuantity,
    condition: str(attrs.condition),
    warranty: str(attrs.warranty),
    stock: pickStock(raw),
    specs: pickSpecs(attrs),
  };
}

function normalizeProducts(json, q) {
  const root = obj(json);
  const list = obj(root.data).list;
  const products = Array.isArray(list) ? list.map(normalizeProduct) : [];
  const chips = normalizeChips(root);
  const total = num(root.total) ?? products.length;
  const limit = num(root.limit) ?? q.limit;

  return {
    chips,
    products,
    total,
    page: num(root.page) ?? q.page,
    limit,
    totalPages: num(root.totalPages) ?? Math.max(1, Math.ceil(total / limit)),
  };
}

// perVisitor: true only from /products components (they render per request); the home page shelves leave it off.
export const getProducts = cache(async (q, perVisitor = false) => {
  // admin update par revalidateTag("products") se foran refresh
  const { status, body } = await fetchShared(
    "Products",
    `${API_URL}/api/products?${toApiParams(q)}`,
    {},
    { revalidate: 300, tags: ["products"] },
    perVisitor,
  );
  if (status === 404) {
    return {
      products: [],
      chips: [],
      total: 0,
      page: q.page,
      limit: q.limit,
      totalPages: 1,
    };
  }
  return normalizeProducts(body, q);
});

export const getSingleProduct = cache(async (slug) => {
  const res = await fetch(`${API_URL}/api/products/${slug}`, {
    method: "GET",
    headers: { accept: "application/json", ...internalHeaders },
    // cache: "no-store",
    next: { revalidate: 120 },
  });
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Product API failed: ${res.status}`);
  const json = await res.json();
  return json?.data ?? null;
});

export async function getBrandSections() {
  const res = await fetch(
    `${API_URL}/api/products/brand-section?paginate=true`,
    {
      headers: { accept: "*/*", ...internalHeaders },

      next: { revalidate: 300 },
    },
  );
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Brand sections request failed (${res.status})`);

  const json = obj(await res.json());
  const list = Array.isArray(json.data) ? json.data : [];
  return list
    .map((item) => normalizeSection(obj(item)))
    .filter((s) => s !== null);
}

export function brandHref(section) {
  return hrefFor({
    // category: section.category.name,
    subCategory: section.subCategory.name,
    page: 1,
    limit: DEFAULT_LIMIT,
    filters: {},
  });
}

export const getDeals = async () => {
  const res = await fetch(`${API_URL}/api/products/deals`, {
    headers: { accept: "*/*", ...internalHeaders },
    next: { revalidate: 300 },
  });
  if (res.status === 404) {
    return {
      data: [],
    };
  }
  if (!res.ok) throw new Error(`Deals request failed (${res.status})`);
  const data = await res.json();
  return data?.data?.[0];
};

export async function getInstallmentPlan() {
  const res = await fetch(INSTALLMENT_API_URL, {
    headers: { accept: "*/*" },
    next: { revalidate: 60 * 60 * 24 },
  });

  if (res.status === 404) {
    return {};
  }
  if (!res.ok) throw new Error(`Products request failed (${res.status})`);
  const data = await res.json();
  return data;
}
