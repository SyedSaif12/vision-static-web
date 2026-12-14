// Search engines may index the site only on production, and only when ALLOW_INDEXING is "true".
// Both are server settings, read at request time. Anything else means "do not index".
export const isProduction = () => process.env.APP_ENV === "production";

export const indexingAllowed = () =>
  isProduction() && process.env.ALLOW_INDEXING === "true";
