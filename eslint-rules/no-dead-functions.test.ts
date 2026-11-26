import { type Rule, RuleTester } from "eslint";
import tseslint from "typescript-eslint";
import { describe, it } from "vitest";
import { noDeadFunctions } from "./no-dead-functions.ts";

RuleTester.describe = describe;
RuleTester.it = it;
RuleTester.itOnly = it.only;

const ruleTester = new RuleTester({ languageOptions: { parser: tseslint.parser } });

ruleTester.run("no-dead-functions", noDeadFunctions as unknown as Rule.RuleModule, {
  valid: [
    {
      name: "a load-time call reaches the whole call tree",
      code: "main();\nfunction main() { loadSlots(); }\nfunction loadSlots() { parseSlot(); }\nfunction parseSlot() {}",
    },
    {
      name: "a variable initializer is load-time code",
      code: "const SLOT = buildSlot();\nfunction buildSlot() { return 1; }",
    },
    {
      name: "a call inside a top-level if is load-time code",
      code: "if (import.meta.main) main();\nfunction main() {}",
    },
    {
      name: "an exported function reaches its helpers",
      code: "export function bookSlot() { saveSlot(); }\nfunction saveSlot() {}",
    },
    {
      name: "a default-exported function reaches its helpers",
      code: "export default function () { saveSlot(); }\nfunction saveSlot() {}",
    },
    {
      name: "the export list form counts as an export",
      code: "function bookSlot() {}\nexport { bookSlot };",
    },
    {
      name: "a renamed export counts as an export",
      code: "function bookSlot() {}\nexport { bookSlot as book };",
    },
    {
      name: "a function passed by name counts as a use",
      code: "export function findBooked(slots: number[]) { return slots.filter(checkIsBooked); }\nfunction checkIsBooked(slot: number) { return slot > 0; }",
    },
    {
      name: "a method of an exported class reaches its helpers",
      code: "export class SlotStore { save() { writeSlot(); } }\nfunction writeSlot() {}",
    },
    {
      name: "a class reached from load-time code reaches its helpers",
      code: "const STORE = new SlotStore();\nclass SlotStore { save() { writeSlot(); } }\nfunction writeSlot() {}",
    },
    {
      name: "a describe block in a test file is load-time code",
      code: "describe('slots', () => { it('books', () => { bookSlot(); }); });\nfunction bookSlot() {}",
    },
  ],
  invalid: [
    {
      name: "a helper used by both a live and a dead function stays live",
      code: "export function bookSlot() { saveSlot(); }\nfunction cancelSlot() { saveSlot(); }\nfunction saveSlot() {}",
      errors: [{ messageId: "deadFunction", data: { name: "cancelSlot" }, line: 2 }],
    },
    {
      name: "a shadowed name does not count as a use",
      code: "export function bookSlot() { const saveSlot = () => {}; saveSlot(); }\nfunction saveSlot() {}",
      errors: [{ messageId: "deadFunction", data: { name: "saveSlot" } }],
    },
    {
      name: "a shadowed parameter does not count as a use",
      code: "export function bookSlot(saveSlot: () => void) { saveSlot(); }\nfunction saveSlot() {}",
      errors: [{ messageId: "deadFunction", data: { name: "saveSlot" } }],
    },
    {
      name: "self-recursion alone does not make a function live",
      code: "function countDown(n: number): number { return n > 0 ? countDown(n - 1) : 0; }",
      errors: [{ messageId: "deadFunction", data: { name: "countDown" } }],
    },
    {
      name: "two dead functions that call each other are both reported",
      code: "function pingA() { pingB(); }\nfunction pingB() { pingA(); }",
      errors: [
        { messageId: "deadFunction", data: { name: "pingA" }, line: 1 },
        { messageId: "deadFunction", data: { name: "pingB" }, line: 2 },
      ],
    },
    {
      name: "a helper used only by a dead function is reported with it",
      code: "export function bookSlot() {}\nfunction cancelSlot() { saveSlot(); }\nfunction saveSlot() {}",
      errors: [
        { messageId: "deadFunction", data: { name: "cancelSlot" }, line: 2 },
        { messageId: "deadFunction", data: { name: "saveSlot" }, line: 3 },
      ],
    },
    {
      name: "a helper used only by a dead class is reported",
      code: "class SlotStore { save() { writeSlot(); } }\nfunction writeSlot() {}",
      errors: [{ messageId: "deadFunction", data: { name: "writeSlot" } }],
    },
    {
      name: "a function that is never referenced is reported",
      code: "main();\nfunction main() {}\nfunction saveSlot() {}",
      errors: [{ messageId: "deadFunction", data: { name: "saveSlot" }, line: 3, column: 10 }],
    },
  ],
});
