import { AST_NODE_TYPES, ESLintUtils, type TSESLint, type TSESTree } from "@typescript-eslint/utils";
import { buildCallGraph, type CallGraph, type GraphNode } from "./call-graph.ts";

type FunctionNode = TSESTree.FunctionDeclaration;

type FunctionOrder = {
  actual: FunctionNode[];
  expected: FunctionNode[];
};

type RisingRun = {
  length: number;
  lastRank: number;
  indexes: number[];
};

type Misplacement = {
  node: FunctionNode;
  expectedPrevious: FunctionNode | undefined;
  expectedNext: FunctionNode | undefined;
};

export const stepdown = ESLintUtils.RuleCreator.withoutDocs({
  meta: {
    type: "suggestion",
    fixable: "code",
    messages: {
      moveBelow: "Move `{{name}}` right below `{{previous}}`, so each function sits below its first caller",
      moveAbove: "Move `{{name}}` above `{{next}}`, so each function sits below its first caller",
    },
    schema: [],
    defaultOptions: [],
  },
  create(context) {
    return {
      Program: () => {
        const order = findFunctionOrder(buildCallGraph(context.sourceCode));
        findMisplacements(order).forEach((misplacement, index) => {
          context.report({
            node: misplacement.node.id ?? misplacement.node,
            ...describeMisplacement(misplacement),
            ...(index === 0 ? { fix: (fixer) => fixOrder(fixer, order, context.sourceCode) } : {}),
          });
        });
      },
    };
  },
});

function findFunctionOrder(graph: CallGraph): FunctionOrder {
  const expected = walkDepthFirst(graph.startPoints, graph.edges, new Set()).filter(checkIsFunction);
  const placed = new Set<GraphNode>(expected);
  const actual = graph.nodes.filter(checkIsFunction).filter((node) => placed.has(node));
  return { actual, expected };
}

function walkDepthFirst(nodes: GraphNode[], edges: Map<GraphNode, GraphNode[]>, visited: Set<GraphNode>): GraphNode[] {
  return nodes.flatMap((node) => {
    if (visited.has(node)) return [];
    visited.add(node);
    return [node, ...walkDepthFirst(edges.get(node) ?? [], edges, visited)];
  });
}

function checkIsFunction(node: GraphNode): node is FunctionNode {
  return node.type === AST_NODE_TYPES.FunctionDeclaration;
}

function findMisplacements({ actual, expected }: FunctionOrder): Misplacement[] {
  const ranks = actual.map((node) => expected.indexOf(node));
  const kept = findLongestRisingRun(ranks);
  return actual.flatMap((node, index) => {
    if (kept.has(index)) return [];
    const rank = ranks[index] ?? 0;
    return [{ node, expectedPrevious: expected[rank - 1], expectedNext: expected[rank + 1] }];
  });
}

function findLongestRisingRun(ranks: number[]): Set<number> {
  const runs: RisingRun[] = [];
  ranks.forEach((rank) => {
    const options = runs.filter((run) => run.lastRank < rank);
    const best = pickBestRun(options);
    runs.push({ length: (best?.length ?? 0) + 1, lastRank: rank, indexes: [...(best?.indexes ?? []), runs.length] });
  });
  return new Set(pickBestRun(runs)?.indexes ?? []);
}

function pickBestRun(runs: RisingRun[]): RisingRun | undefined {
  return runs.reduce<RisingRun | undefined>((best, run) => {
    if (!best) return run;
    const isLonger = run.length > best.length;
    const isEqualButKeepsCallers = run.length === best.length && run.lastRank < best.lastRank;
    return isLonger || isEqualButKeepsCallers ? run : best;
  }, undefined);
}

function describeMisplacement({ node, expectedPrevious, expectedNext }: Misplacement) {
  const name = getName(node);
  if (expectedPrevious) return { messageId: "moveBelow", data: { name, previous: getName(expectedPrevious) } } as const;
  return { messageId: "moveAbove", data: { name, next: expectedNext ? getName(expectedNext) : "" } } as const;
}

function getName(node: FunctionNode): string {
  return node.id?.name ?? "the default export";
}

function fixOrder(
  fixer: TSESLint.RuleFixer,
  { actual, expected }: FunctionOrder,
  sourceCode: Readonly<TSESLint.SourceCode>,
): TSESLint.RuleFix {
  const slots = actual.map((node) => findMovableRange(node, sourceCode));
  const contents = expected.map((node) => sourceCode.text.slice(...findMovableRange(node, sourceCode)));
  const reordered = slots
    .map((slot, index) => {
      const gapStart = slots[index - 1]?.[1] ?? slot[0];
      return sourceCode.text.slice(gapStart, slot[0]) + (contents[index] ?? "");
    })
    .join("");
  const start = slots[0]?.[0] ?? 0;
  const end = slots.at(-1)?.[1] ?? 0;
  return fixer.replaceTextRange([start, end], reordered);
}

function findMovableRange(node: FunctionNode, sourceCode: Readonly<TSESLint.SourceCode>): TSESTree.Range {
  const statement = node.parent.type === AST_NODE_TYPES.Program ? node : node.parent;
  const [firstComment] = sourceCode.getCommentsBefore(statement);
  return [firstComment?.range[0] ?? statement.range[0], statement.range[1]];
}
