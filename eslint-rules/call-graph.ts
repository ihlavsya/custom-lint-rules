import { AST_NODE_TYPES, type TSESLint, type TSESTree } from "@typescript-eslint/utils";

export type GraphNode = TSESTree.FunctionDeclaration | TSESTree.ClassDeclaration;

export type CallGraph = {
  nodes: GraphNode[];
  edges: Map<GraphNode, GraphNode[]>;
  startPoints: GraphNode[];
  reachable: Set<GraphNode>;
};

type ReferenceSource = {
  owner: GraphNode | undefined;
  isInExportList: boolean;
};

type NodeReference = ReferenceSource & {
  target: GraphNode;
  position: number;
};

type StartPointInput = {
  loadTimeTargets: GraphNode[];
  exported: GraphNode[];
  edges: Map<GraphNode, GraphNode[]>;
  reachable: Set<GraphNode>;
};

type CycleRootInput = {
  candidates: GraphNode[];
  covered: Set<GraphNode>;
  edges: Map<GraphNode, GraphNode[]>;
};

export function buildCallGraph(sourceCode: Readonly<TSESLint.SourceCode>): CallGraph {
  const nodes = findTopLevelNodes(sourceCode.ast);
  const references = findNodeReferences(sourceCode, nodes);
  const edges = buildEdges(nodes, references);
  const loadTimeTargets = findLoadTimeTargets(references);
  const exported = findExportedNodes(nodes, references);
  const reachable = findReachable([...loadTimeTargets, ...exported], edges);
  const startPoints = orderStartPoints({ loadTimeTargets, exported, edges, reachable });
  return { nodes, edges, startPoints, reachable };
}

function findTopLevelNodes(program: TSESTree.Program): GraphNode[] {
  return program.body.flatMap((statement) => toGraphNode(unwrapExport(statement)) ?? []);
}

function toGraphNode(node: TSESTree.Node | null | undefined): GraphNode | undefined {
  if (node?.type === AST_NODE_TYPES.FunctionDeclaration || node?.type === AST_NODE_TYPES.ClassDeclaration) return node;
  return undefined;
}

function unwrapExport(statement: TSESTree.Node): TSESTree.Node | null | undefined {
  return checkIsExport(statement) ? statement.declaration : statement;
}

function checkIsExport(
  node: TSESTree.Node | undefined,
): node is TSESTree.ExportNamedDeclaration | TSESTree.ExportDefaultDeclaration {
  return node?.type === AST_NODE_TYPES.ExportNamedDeclaration || node?.type === AST_NODE_TYPES.ExportDefaultDeclaration;
}

function findNodeReferences(sourceCode: Readonly<TSESLint.SourceCode>, nodes: GraphNode[]): NodeReference[] {
  return (sourceCode.scopeManager?.scopes ?? [])
    .flatMap((scope) => scope.references)
    .flatMap((reference) => {
      const target = findTarget(reference.resolved, nodes);
      if (!target) return [];
      const source = findReferenceSource(reference.identifier, nodes);
      return [{ ...source, target, position: reference.identifier.range[0] }];
    })
    .sort((left, right) => left.position - right.position);
}

function findTarget(variable: TSESLint.Scope.Variable | null, nodes: GraphNode[]): GraphNode | undefined {
  if (!variable) return undefined;
  return nodes.find((node) => variable.defs.some((def) => def.node === node));
}

function findReferenceSource(identifier: TSESTree.Node, nodes: GraphNode[]): ReferenceSource {
  const statement = findTopLevelStatement(identifier);
  const owner = nodes.find((node) => node === unwrapExport(statement));
  return { owner, isInExportList: !owner && checkIsExportList(statement) };
}

function findTopLevelStatement(node: TSESTree.Node): TSESTree.Node {
  let current = node;
  while (current.parent && current.parent.type !== AST_NODE_TYPES.Program) current = current.parent;
  return current;
}

function checkIsExportList(statement: TSESTree.Node): boolean {
  if (statement.type === AST_NODE_TYPES.ExportNamedDeclaration) return statement.declaration === null;
  return (
    statement.type === AST_NODE_TYPES.ExportDefaultDeclaration &&
    statement.declaration.type === AST_NODE_TYPES.Identifier
  );
}

function buildEdges(nodes: GraphNode[], references: NodeReference[]): Map<GraphNode, GraphNode[]> {
  const edges = new Map<GraphNode, GraphNode[]>(nodes.map((node) => [node, []]));
  for (const { owner, target } of references) {
    if (!owner || owner === target) continue;
    const targets = edges.get(owner) ?? [];
    if (!targets.includes(target)) targets.push(target);
  }
  return edges;
}

function findLoadTimeTargets(references: NodeReference[]): GraphNode[] {
  const loadTime = references.filter((reference) => !reference.owner && !reference.isInExportList);
  return [...new Set(loadTime.map((reference) => reference.target))];
}

function findExportedNodes(nodes: GraphNode[], references: NodeReference[]): GraphNode[] {
  const listed = new Set(references.filter((reference) => reference.isInExportList).map((reference) => reference.target));
  return nodes.filter((node) => checkIsExport(node.parent) || listed.has(node));
}

function findReachable(startPoints: GraphNode[], edges: Map<GraphNode, GraphNode[]>): Set<GraphNode> {
  const reachable = new Set<GraphNode>();
  const pending = [...startPoints];
  for (let node = pending.pop(); node; node = pending.pop()) {
    if (reachable.has(node)) continue;
    reachable.add(node);
    pending.push(...(edges.get(node) ?? []));
  }
  return reachable;
}

function orderStartPoints({ loadTimeTargets, exported, edges, reachable }: StartPointInput): GraphNode[] {
  const placedByLoadTime = findReachable(loadTimeTargets, edges);
  const unplacedExports = exported.filter((node) => !placedByLoadTime.has(node));
  const calledByLiveCode = new Set([...reachable].flatMap((node) => edges.get(node) ?? []));
  const uncalledExports = unplacedExports.filter((node) => !calledByLiveCode.has(node));
  const exportsWithHelpers = uncalledExports.filter((node) => checkHasHelpers(node, edges));
  const exportsWithNoLinks = uncalledExports.filter((node) => !checkHasHelpers(node, edges));
  const covered = new Set([...placedByLoadTime, ...findReachable(exportsWithHelpers, edges), ...exportsWithNoLinks]);
  const cycleRoots = pickCycleRoots({ candidates: unplacedExports, covered, edges });
  return [...loadTimeTargets, ...exportsWithHelpers, ...cycleRoots, ...exportsWithNoLinks];
}

function checkHasHelpers(node: GraphNode, edges: Map<GraphNode, GraphNode[]>): boolean {
  return (edges.get(node) ?? []).length > 0;
}

function pickCycleRoots({ candidates, covered, edges }: CycleRootInput): GraphNode[] {
  const seen = new Set(covered);
  const roots: GraphNode[] = [];
  for (const node of candidates) {
    if (seen.has(node)) continue;
    roots.push(node);
    findReachable([node], edges).forEach((reached) => seen.add(reached));
  }
  return roots;
}
