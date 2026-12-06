import { describe, it, expect, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {} }) }));
const { GenerateForm } = await import("../components/GenerateForm");

describe("GenerateForm", () => {
  // Protects: password managers treating the app-name box as a username field and autofilling it.
  it("tells password managers to leave the app-name box alone", () => {
    const html = renderToStaticMarkup(<GenerateForm />);
    const appInput = html.match(/<input[^>]*placeholder="App name[^>]*>/)?.[0] ?? "";
    expect(appInput).toMatch(/autocomplete="off"/i); // attribute names are case-insensitive in HTML
    expect(appInput).toContain("data-1p-ignore");
    expect(appInput).toContain('data-lpignore="true"');
  });
});
