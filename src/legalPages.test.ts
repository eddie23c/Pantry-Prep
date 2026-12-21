import { describe, expect, it } from "vitest";
import { COMPANY, contactHtml, whoWeAreHtml } from "./legal";
import { LEGAL_FILES, legalPageHtml } from "./legalPages";

describe("legal pages", () => {
  it("builds a standalone page for each, linking the others", () => {
    const html = legalPageHtml("privacy");
    expect(html).toContain("<title>Pantry Prep: Privacy</title>");
    expect(html).toContain("Your store stays on your phone");
    expect(html).toContain(`href="./${LEGAL_FILES.terms}"`);
    expect(html).not.toContain(`href="./${LEGAL_FILES.privacy}"`);
  });

  it("never shows half-filled company details", () => {
    const empty = { name: "", number: "", address: "", email: "", icoNumber: "" };
    expect(whoWeAreHtml(empty)).toContain("independent developer");
    expect(contactHtml(empty)).toContain("github.com");
    const filled = { name: "Pantry Prep Ltd", number: "12345678", address: "1 High St, Leeds", email: "hello@example.co.uk", icoNumber: "ZB000000" };
    expect(whoWeAreHtml(filled)).toBe("Pantry Prep is run by Pantry Prep Ltd, a company registered in England and Wales, company number 12345678. Our registered office is 1 High St, Leeds. We are the controller of the personal data described here. We are registered with the Information Commissioner's Office, number ZB000000.");
    expect(contactHtml(filled)).toBe('<a href="mailto:hello@example.co.uk">hello@example.co.uk</a>');
  });

  it("has no placeholder brackets in the shipped text", () => {
    for (const p of Object.keys(LEGAL_FILES) as (keyof typeof LEGAL_FILES)[]) expect(legalPageHtml(p)).not.toMatch(/\[[A-Z ]+\]|undefined/);
    expect(typeof COMPANY.name).toBe("string");
  });
});
