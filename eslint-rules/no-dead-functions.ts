import { AST_NODE_TYPES, ESLintUtils } from "@typescript-eslint/utils";
import { buildCallGraph } from "./call-graph.ts";

export const noDeadFunctions = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: "problem",
    messages: {
      deadFunction: "`{{name}}` is never reached from load-time code or an export, so it is dead code",
    },
    schema: [],
    defaultOptions: [],
  },
  create(context) {
    return {
      Program: () => {
        const graph = buildCallGraph(context.sourceCode);
        graph.nodes
          .filter((node) => node.type === AST_NODE_TYPES.FunctionDeclaration)
          .filter((node) => !graph.reachable.has(node))
          .forEach((node) => {
            if (!node.id) return;
            context.report({ node: node.id, messageId: "deadFunction", data: { name: node.id.name } });
          });
      },
    };
  },
});
