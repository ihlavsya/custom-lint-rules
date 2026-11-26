import type { ESLint } from "eslint";
import { defineConfig, globalIgnores } from "eslint/config";
import tseslint from "typescript-eslint";
import { checkPrefixForBooleanFunctions } from "./eslint-rules/check-prefix-for-boolean-functions.ts";
import { noComments } from "./eslint-rules/no-comments.ts";
import { noDeadFunctions } from "./eslint-rules/no-dead-functions.ts";
import { stepdown } from "./eslint-rules/stepdown.ts";

export default defineConfig(globalIgnores(["dist/"]), {
  files: ["**/*.ts"],
  extends: [tseslint.configs.strictTypeChecked, tseslint.configs.stylisticTypeChecked],
  plugins: {
    local: {
      rules: {
        "check-prefix-for-boolean-functions": checkPrefixForBooleanFunctions,
        "no-comments": noComments,
        "no-dead-functions": noDeadFunctions,
        stepdown,
      },
    } as unknown as ESLint.Plugin,
  },
  languageOptions: {
    parserOptions: { projectService: true },
  },
  rules: {
    "local/check-prefix-for-boolean-functions": "error",
    "local/no-comments": "error",
    "local/no-dead-functions": "error",
    "local/stepdown": "error",
    "func-style": ["error", "declaration"],
    "@typescript-eslint/consistent-type-definitions": ["error", "type"],
    "@typescript-eslint/switch-exhaustiveness-check": "error",
    "@typescript-eslint/strict-boolean-expressions": "error",
    eqeqeq: "error",
    "no-param-reassign": "error",
    "@typescript-eslint/no-unused-vars": "error",
    "@typescript-eslint/naming-convention": [
      "error",
      { selector: "default", format: ["camelCase"] },
      { selector: "typeLike", format: ["PascalCase"] },
      {
        selector: "variable",
        modifiers: ["const", "global"],
        format: ["camelCase", "PascalCase", "UPPER_CASE"],
      },
      {
        selector: ["variable", "parameter"],
        types: ["boolean"],
        format: ["PascalCase"],
        prefix: ["is", "has", "should", "can"],
      },
      { selector: "typeProperty", format: ["camelCase"], leadingUnderscore: "allow" },
      { selector: ["objectLiteralProperty", "objectLiteralMethod"], format: null },
    ],
  },
});
