import { type Rule, RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { describe, it } from "vitest";
import { stepdown } from "./stepdown.ts";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

ruleTester.run("stepdown", stepdown as unknown as Rule.RuleModule, {
  valid: [
    {
      name: "the full example from the design page is in order",
      code: [
        "main();",
        "function main() { loadSlots(); printSummary(); saveReport(); }",
        "function loadSlots() { parseSlot(); }",
        "function parseSlot() {}",
        "function printSummary() { formatMoney(); }",
        "function formatMoney() {}",
        "export function saveReport() {}",
        "export function buildReceipt() { buildInvoice(); }",
        "export function buildInvoice() { buildLine(); formatMoney(); }",
        "function buildLine() {}",
        "export function checkIsFree(slots: number[]) { return slots.some(checkIsOverlapping); }",
        "function checkIsOverlapping(slot: number) { return slot > 0; }",
        "export function readCurrency() {}",
        "function printOldSummary() { roundToEuro(); formatMoney(); }",
        "function roundToEuro() {}",
        "function pingA() { pingB(); }",
        "function pingB() { pingA(); }",
      ].join("\n"),
    },
    {
      name: "types and constants between functions do not count",
      code: "type Slot = number;\nexport function bookSlot() { saveSlot(); }\nconst LIMIT = 3;\nfunction saveSlot() {}",
    },
    {
      name: "recursion does not move a function",
      code: "export function countDown(n: number): number { return n > 0 ? countDown(n - 1) : stop(); }\nfunction stop() { return 0; }",
    },
    {
      name: "dead functions can be anywhere",
      code: "function printOldSummary() {}\nexport function bookSlot() { saveSlot(); }\nfunction saveSlot() {}",
    },
    {
      name: "classes are not ordered",
      code: "function writeSlot() {}\nexport class SlotStore { save() { writeSlot(); } }",
    },
    {
      name: "start points of the same group keep the file order",
      code: "export function buildReceipt() { formatLine(); }\nfunction formatLine() {}\nexport function checkIsFree() { checkIsOverlapping(); }\nfunction checkIsOverlapping() {}",
    },
  ],
  invalid: [
    {
      name: "a helper above its caller moves below it",
      code: "function saveSlot() {}\nexport function bookSlot() { saveSlot(); }",
      output: "export function bookSlot() { saveSlot(); }\nfunction saveSlot() {}",
      errors: [{ messageId: "moveBelow", data: { name: "saveSlot", previous: "bookSlot" }, line: 1 }],
    },
    {
      name: "helpers come depth-first, before the next function on the same level",
      code: "main();\nfunction main() { loadSlots(); printSummary(); }\nfunction loadSlots() { parseSlot(); }\nfunction printSummary() {}\nfunction parseSlot() {}",
      output:
        "main();\nfunction main() { loadSlots(); printSummary(); }\nfunction loadSlots() { parseSlot(); }\nfunction parseSlot() {}\nfunction printSummary() {}",
      errors: [{ messageId: "moveBelow", data: { name: "printSummary", previous: "parseSlot" }, line: 4 }],
    },
    {
      name: "a shared helper sits below its first caller",
      code: "export function buildReceipt() { buildLine(); }\nexport function printSummary() { formatMoney(); }\nfunction buildLine() { formatMoney(); }\nfunction formatMoney() {}",
      output:
        "export function buildReceipt() { buildLine(); }\nfunction buildLine() { formatMoney(); }\nfunction formatMoney() {}\nexport function printSummary() { formatMoney(); }",
      errors: [{ messageId: "moveBelow", data: { name: "printSummary", previous: "formatMoney" }, line: 2 }],
    },
    {
      name: "load-time code decides the order, even for exports above it",
      code: "export function saveReport() {}\nmain();\nfunction main() { saveReport(); }",
      output: "function main() { saveReport(); }\nmain();\nexport function saveReport() {}",
      errors: [{ messageId: "moveBelow", data: { name: "saveReport", previous: "main" }, line: 1 }],
    },
    {
      name: "the fewest moves win: one caller moves up instead of two helpers moving down",
      code: "function buildLine() {}\nfunction formatMoney() {}\nexport function buildReceipt() { buildLine(); formatMoney(); }",
      output: "export function buildReceipt() { buildLine(); formatMoney(); }\nfunction buildLine() {}\nfunction formatMoney() {}",
      errors: [{ messageId: "moveAbove", data: { name: "buildReceipt", next: "buildLine" }, line: 3 }],
    },
    {
      name: "the first function gets an above message when it is the one to move",
      code: "export function bookSlot() { saveSlot(); }\nfunction saveSlot() {}\nmain();\nfunction main() { bookSlot(); }",
      output: "function main() { bookSlot(); }\nexport function bookSlot() { saveSlot(); }\nmain();\nfunction saveSlot() {}",
      errors: [{ messageId: "moveAbove", data: { name: "main", next: "bookSlot" }, line: 4 }],
    },
    {
      name: "a function passed by name counts as a call",
      code: "function checkIsBooked(slot: number) { return slot > 0; }\nexport function findBooked(slots: number[]) { return slots.filter(checkIsBooked); }",
      output:
        "export function findBooked(slots: number[]) { return slots.filter(checkIsBooked); }\nfunction checkIsBooked(slot: number) { return slot > 0; }",
      errors: [{ messageId: "moveBelow", data: { name: "checkIsBooked", previous: "findBooked" } }],
    },
    {
      name: "dead code and other statements stay where they are",
      code: "function saveSlot() {}\nconst LIMIT = 3;\nfunction printOldSummary() {}\nexport function bookSlot() { saveSlot(); }",
      output: "export function bookSlot() { saveSlot(); }\nconst LIMIT = 3;\nfunction printOldSummary() {}\nfunction saveSlot() {}",
      errors: [{ messageId: "moveBelow", data: { name: "saveSlot", previous: "bookSlot" } }],
    },
    {
      name: "a comment above a function moves with it",
      code: "// eslint-disable-next-line no-console\nfunction saveSlot() {}\nexport function bookSlot() { saveSlot(); }",
      output: "export function bookSlot() { saveSlot(); }\n// eslint-disable-next-line no-console\nfunction saveSlot() {}",
      errors: [{ messageId: "moveBelow", data: { name: "saveSlot", previous: "bookSlot" } }],
    },
    {
      name: "only the functions that must move are reported",
      code: "export function main() { a(); b(); c(); d(); }\nfunction d() {}\nfunction a() {}\nfunction b() {}\nfunction c() {}",
      output: "export function main() { a(); b(); c(); d(); }\nfunction a() {}\nfunction b() {}\nfunction c() {}\nfunction d() {}",
      errors: [{ messageId: "moveBelow", data: { name: "d", previous: "c" }, line: 2 }],
    },
  ],
});
