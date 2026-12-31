/**
 * Structural reconcile: mutate an Immer draft until it deep-equals `next`, touching only what
 * differs. Used to turn an external file edit into small, undoable patches.
 */

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function deepEqual(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a)) {
    if (!Array.isArray(b) || a.length !== b.length) return false;
    return a.every((x, i) => deepEqual(x, b[i]));
  }
  if (isPlainObject(a)) {
    if (!isPlainObject(b)) return false;
    const ka = Object.keys(a);
    if (ka.length !== Object.keys(b).length) return false;
    return ka.every((k) => Object.hasOwn(b, k) && deepEqual(a[k], b[k]));
  }
  return false;
}

function sameIdentity(a: unknown, b: unknown): boolean {
  // Array items that carry ids (slides, objects) are only reconciled in place when the ids match.
  if (isPlainObject(a) && isPlainObject(b) && ('id' in a || 'id' in b)) return a['id'] === b['id'];
  return true;
}

/** Make the draft container `draft` (object or array) equal to `next`, in place. */
export function reconcile(draft: Record<string, unknown> | unknown[], next: Record<string, unknown> | unknown[]): void {
  if (Array.isArray(draft) && Array.isArray(next)) {
    if (draft.length > next.length) draft.splice(next.length);
    next.forEach((value, i) => {
      if (i >= draft.length) draft.push(value);
      else reconcileSlot(draft, i, value);
    });
    return;
  }
  if (isPlainObject(draft) && isPlainObject(next)) {
    for (const key of Object.keys(draft)) if (!Object.hasOwn(next, key)) delete draft[key];
    for (const [key, value] of Object.entries(next)) reconcileSlot(draft, key, value);
  }
}

function reconcileSlot(container: Record<string, unknown> | unknown[], key: string | number, value: unknown): void {
  const slot = container as Record<string | number, unknown>;
  const old = slot[key];
  if (deepEqual(old, value)) return;
  const bothArrays = Array.isArray(old) && Array.isArray(value);
  const bothObjects = isPlainObject(old) && isPlainObject(value) && sameIdentity(old, value);
  if (bothArrays || bothObjects) reconcile(old as Record<string, unknown>, value as Record<string, unknown>);
  else slot[key] = value;
}
