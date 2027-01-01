/** One element of a drawn tree, as far as it is read here. */
export type TreeNode = { type?: unknown; props?: { text?: unknown }; children?: unknown }

/** A drawn tree with the elements that `draw` answers for replaced; every other element stays the one it was. */
export async function redrawn<T>(node: T, draw: (node: TreeNode) => Promise<unknown>): Promise<T> {
  if (Array.isArray(node)) return (await Promise.all(node.map(child => redrawn(child, draw)))) as T
  if (typeof node !== 'object' || node === null) return node
  const other = await draw(node)
  if (other !== undefined) return other as T
  const { children } = node as TreeNode
  return children === undefined ? node : { ...node, children: await redrawn(children, draw) }
}
