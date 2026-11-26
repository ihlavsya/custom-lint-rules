import { ESLintUtils } from "@typescript-eslint/utils";
import { type ESLint, Linter } from "eslint";
import tseslint from "typescript-eslint";
import { describe, expect, it } from "vitest";
import { buildCallGraph, type CallGraph, type GraphNode } from "./call-graph.ts";

describe("buildCallGraph", () => {
  it("lists top-level functions and classes in source order, but not arrow functions", () => {
    const graph = buildGraphFor("export function bookSlot() {}\nclass SlotStore {}\nconst load = () => {};\nfunction saveSlot() {}");
    expect(graph.nodes.map(getName)).toEqual(["bookSlot", "SlotStore", "saveSlot"]);
  });

  it("orders each node's edges by the first reference and skips self-references", () => {
    const graph = buildGraphFor(
      "export function main() { saveSlot(); loadSlot(); saveSlot(); main(); }\nfunction loadSlot() {}\nfunction saveSlot() {}",
    );
    expect(getEdgeNames(graph)).toEqual({ main: ["saveSlot", "loadSlot"], loadSlot: [], saveSlot: [] });
  });

  it("keeps load-time references out of the edges", () => {
    const graph = buildGraphFor("main();\nfunction main() {}");
    expect(getEdgeNames(graph)).toEqual({ main: [] });
  });

  it("puts load-time code first, even when an export comes above it in the file", () => {
    const graph = buildGraphFor(
      "export function buildReceipt() { formatLine(); }\nmain();\nfunction main() {}\nfunction formatLine() {}",
    );
    expect(graph.startPoints.map(getName)).toEqual(["main", "buildReceipt"]);
  });

  it("puts exports with helpers before exports with no links, and keeps file order inside each group", () => {
    const graph = buildGraphFor(
      [
        "export function readCurrency() {}",
        "export function checkIsFree() { checkIsOverlapping(); }",
        "export function readLocale() {}",
        "export function buildReceipt() { formatLine(); }",
        "function checkIsOverlapping() {}",
        "function formatLine() {}",
      ].join("\n"),
    );
    expect(graph.startPoints.map(getName)).toEqual(["checkIsFree", "buildReceipt", "readCurrency", "readLocale"]);
  });

  it("does not make an export a start point when load-time code reaches it", () => {
    const graph = buildGraphFor("main();\nfunction main() { saveReport(); }\nexport function saveReport() {}");
    expect(graph.startPoints.map(getName)).toEqual(["main"]);
  });

  it("does not make an export a start point when another export calls it", () => {
    const graph = buildGraphFor(
      "export function buildInvoice() { buildLine(); }\nexport function buildReceipt() { buildInvoice(); }\nfunction buildLine() {}",
    );
    expect(graph.startPoints.map(getName)).toEqual(["buildReceipt"]);
  });

  it("keeps an export as a start point when only dead code calls it", () => {
    const graph = buildGraphFor("function printOldSummary() { readCurrency(); }\nexport function readCurrency() {}");
    expect(graph.startPoints.map(getName)).toEqual(["readCurrency"]);
    expect([...graph.reachable].map(getName)).toEqual(["readCurrency"]);
  });

  it("makes the first export of an export cycle the start point", () => {
    const graph = buildGraphFor("export function pingA() { pingB(); }\nexport function pingB() { pingA(); }");
    expect(graph.startPoints.map(getName)).toEqual(["pingA"]);
  });

  it("treats an export list as an export, not as load-time code", () => {
    const graph = buildGraphFor(
      "export { readCurrency, buildReceipt };\nfunction readCurrency() {}\nfunction buildReceipt() { formatLine(); }\nfunction formatLine() {}",
    );
    expect(graph.startPoints.map(getName)).toEqual(["buildReceipt", "readCurrency"]);
  });

  it("treats a call in an exported constant as load-time code", () => {
    const graph = buildGraphFor("export const SLOT = buildSlot();\nexport function readCurrency() {}\nfunction buildSlot() {}");
    expect(graph.startPoints.map(getName)).toEqual(["buildSlot", "readCurrency"]);
  });

  it("counts an anonymous default export as a start point", () => {
    const graph = buildGraphFor("export default function () { saveSlot(); }\nfunction saveSlot() {}");
    expect(graph.startPoints.map(getName)).toEqual(["<anonymous>"]);
    expect([...graph.reachable].map(getName)).toEqual(["<anonymous>", "saveSlot"]);
  });
});

function buildGraphFor(code: string): CallGraph {
  const graphs: CallGraph[] = [];
  const captureGraph = ESLintUtils.RuleCreator.withoutDocs({
    meta: { type: "problem", messages: {}, schema: [], defaultOptions: [] },
    create(context) {
      return {
        Program: () => {
          graphs.push(buildCallGraph(context.sourceCode));
        },
      };
    },
  });
  new Linter().verify(
    code,
    {
      files: ["**/*.ts"],
      languageOptions: { parser: tseslint.parser },
      plugins: { test: { rules: { "capture-graph": captureGraph } } as unknown as ESLint.Plugin },
      rules: { "test/capture-graph": "error" },
    },
    "slots.ts",
  );
  const [graph] = graphs;
  if (!graph) throw new Error("The capture rule did not run");
  return graph;
}

function getName(node: GraphNode): string {
  return node.id?.name ?? "<anonymous>";
}

function getEdgeNames(graph: CallGraph): Record<string, string[]> {
  return Object.fromEntries([...graph.edges].map(([node, targets]) => [getName(node), targets.map(getName)]));
}
