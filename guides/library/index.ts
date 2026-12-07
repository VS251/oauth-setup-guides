// Every library guide, registered by slug. Adding a guide: drop <slug>.json here and add a line.
// (tests/library.test.ts fails if a JSON file in this folder is missing from this list.)
import github from "./github.json";
import gmail from "./gmail.json";
import linkedin from "./linkedin.json";
import salesforce from "./salesforce.json";
import shopify from "./shopify.json";

export const entries: Record<string, unknown> = { github, gmail, linkedin, salesforce, shopify };
