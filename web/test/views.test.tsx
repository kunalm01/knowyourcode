import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import fixture from "../src/fixtures/result.json";
import type { Result } from "../src/types";
import { ResultBody } from "../src/views/Result";

const result = fixture as unknown as Result;
const html = (...rest: string[]) => renderToStaticMarkup(<ResultBody result={result} rest={rest} />);

describe("result screens", () => {
  it("overview labels the result and keeps card order", () => {
    const out = html();
    expect(out).toContain("unofficial");
    expect(out).toContain("AI-generated");
    expect(out).toContain("inferred");
    expect(out.indexOf("Login and tokens")).toBeLessThan(out.indexOf("Database models"));
  });
  it("card shows the fixes, parser label and side quest on request only", () => {
    // one copy button per weak spot, not a second one for the card
    expect(html("card", "auth")).toContain("Copy template");
    expect(html("card", "auth")).not.toContain("Copy as prompt");
    expect(html("card", "auth")).toContain("Write a fix prompt");
    expect(html("card", "auth")).toContain("Test me");
    expect(html("card", "auth")).not.toContain("Explain with my key");
    expect(html("card", "db")).toContain("parser-only");
  });
  it("walkthrough, and weak spots with no AI button for secrets", () => {
    expect(html("walkthrough")).toContain("inferred");
    const weak = html("weak");
    expect(weak).toContain("1 found");
    expect(weak).toContain("app/auth.py:1");
    expect(weak).toContain("Write one prompt for all weak spots");
    expect(weak.match(/Copy template/g)).toHaveLength(2);
    expect(weak.match(/Write a fix prompt/g)).toHaveLength(1);
  });
  it("renders model text as text", () => {
    const evil = { ...result, summary: { ...result.summary, text: "<img src=x onerror=alert(1)>" } };
    expect(renderToStaticMarkup(<ResultBody result={evil} rest={[]} />)).not.toContain("<img");
  });
});
