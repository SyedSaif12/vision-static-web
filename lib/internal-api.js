// Secret shared with the API (no NEXT_PUBLIC_ prefix, so it never reaches the browser).
const key = process.env.INTERNAL_API_KEY;

export const internalHeaders = key ? { "x-internal-api-key": key } : {};
