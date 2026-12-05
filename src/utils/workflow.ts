export const WORKFLOW_CHILD_BATCH_SIZE = 2;

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0')
  ).join('');
}

export async function createWorkflowDocumentId(
  prefix: string,
  ownerId: string,
  code: string
): Promise<string> {
  return `${prefix}_${(await sha256(`${ownerId}\u0000${code}`)).slice(0, 40)}`;
}

export async function createWorkflowFingerprint(value: unknown): Promise<string> {
  return sha256(JSON.stringify(value));
}

export function createWorkflowChildId(
  prefix: string,
  parentId: string,
  index: number
): string {
  return `${prefix}_${parentId}_${index}`;
}

export function isWorkflowComplete(data: {isComplete?: unknown}): boolean {
  return data.isComplete !== false;
}

export function getMissingWorkflowChildren<T extends {id: string}>(
  children: T[],
  existingIds: Set<string>
): T[] {
  return children.filter((child) => !existingIds.has(child.id));
}
