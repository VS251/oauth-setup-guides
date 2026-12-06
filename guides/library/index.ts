// Every library guide, registered by slug. Adding a guide: drop <slug>.json here and add a line.
// (tests/library.test.ts fails if a JSON file in this folder is missing from this list.)
import shopify from "./shopify.json";

export const entries: Record<string, unknown> = { shopify };
