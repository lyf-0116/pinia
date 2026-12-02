import { isReactive, isRef, isShallow, toRaw, triggerRef } from 'vue'
import { isPlainObject } from './types'

/**
 * How a state source is interpreted by {@link mergeState}.
 *
 * - `'patch'`: the source is a partial patch. Only its own keys are written and
 *   keys already present on the target but absent from the source are kept.
 * - `'snapshot'`: the source is the complete state (an SSR payload or a
 *   `$state` replacement). Plain objects are still merged recursively, but
 *   keys missing from the source are removed so a key deleted on the server
 *   cannot resurrect from a store default.
 */
export type StateMergeMode = 'patch' | 'snapshot'

export interface MergeStateOptions {
  mode?: StateMergeMode
  /**
   * Only visit source keys that already exist on the target at every object
   * level. Used by HMR, where the new module definition owns the state shape
   * and values from the previous definition are transplanted onto it.
   *
   * @internal
   */
  onlyExistingKeys?: boolean
}

function replaceCollectionContents(target: unknown, source: unknown): void {
  if (Array.isArray(target) && Array.isArray(source)) {
    target.length = 0
    for (let i = 0; i < source.length; i++) {
      target.push(source[i])
    }
  } else if (target instanceof Set && source instanceof Set) {
    target.clear()
    source.forEach((value) => target.add(value))
  } else if (target instanceof Map && source instanceof Map) {
    target.clear()
    source.forEach((value, key) => target.set(key, value))
  }
}

/**
 * A plain object mutated in place can live inside a shallow ref. Its value is
 * not deeply reactive, so the holder ref must be triggered manually.
 */
function triggerShallowHolder(
  target: Record<PropertyKey, unknown>,
  key: PropertyKey
): void {
  const targetRef = toRaw(target)[key]
  if (isRef(targetRef) && isShallow(targetRef)) {
    triggerRef(targetRef)
  }
}

function mergeObject(
  target: Record<PropertyKey, any>,
  source: Record<PropertyKey, any>,
  options: MergeStateOptions
): void {
  const { mode = 'patch', onlyExistingKeys = false } = options

  // A complete snapshot owns the key set of every plain object: drop the keys
  // the snapshot does not carry.
  if (mode === 'snapshot') {
    for (const key of Object.keys(target)) {
      if (!Object.hasOwn(source, key)) {
        delete target[key]
      }
    }
  }

  // no need to go through symbols because they cannot be serialized anyway
  for (const key in source) {
    if (!Object.hasOwn(source, key)) continue
    // HMR only transplants values for keys declared by the new definition
    if (onlyExistingKeys && !Object.hasOwn(target, key)) continue

    const sourceValue = source[key]

    // A ref is a holder of its own value: assign through it instead of
    // recursing into the ref's inner value.
    if (isRef(sourceValue)) {
      target[key] = sourceValue
      continue
    }

    const targetValue = target[key]

    if (
      isPlainObject(targetValue) &&
      isPlainObject(sourceValue) &&
      Object.hasOwn(target, key) &&
      !isReactive(sourceValue)
    ) {
      // Plain objects own their keys: merge recursively, in place.
      mergeObject(targetValue, sourceValue, options)
      // Assign back so a reactive state tree writes through a possible ref
      // holder and notifies the key change.
      target[key] = targetValue
      triggerShallowHolder(target, key)
    } else if (
      (Array.isArray(targetValue) && Array.isArray(sourceValue)) ||
      (targetValue instanceof Set && sourceValue instanceof Set) ||
      (targetValue instanceof Map && sourceValue instanceof Map)
    ) {
      // Arrays, Sets and Maps own their entries as one collection: replace
      // the whole contents instead of merging entries one by one. Mutating
      // the existing holder keeps the identity shared with the store.
      replaceCollectionContents(targetValue, sourceValue)
      triggerShallowHolder(target, key)
    } else {
      // Primitives, mismatched shapes and other values are replaced wholesale.
      target[key] = sourceValue
    }
  }
}

/**
 * Single entry point for applying state to a Pinia store.
 *
 * This is the one rule for "who owns the keys", shared by every state merge
 * in Pinia:
 *
 * - plain objects are merged recursively;
 * - arrays, `Set` and `Map` are replaced as a whole;
 * - refs are written through their holder.
 *
 * Callers declare whether `source` is a partial patch (`mode: 'patch'`, the
 * default, used by `$patch`) or a complete snapshot (`mode: 'snapshot'`, used
 * by SSR hydration and `$state` assignment). The merge is performed in place
 * on `target` and returns it. It never triggers subscriptions itself, so
 * hydration can run silently before the store starts listening.
 *
 * @param target - current state object or state value to merge into
 * @param source - patch or snapshot to apply
 * @param options - merge mode and optional HMR key policy
 * @returns `target`
 * @internal
 */
export function mergeState<T>(
  target: T,
  source: unknown,
  options: MergeStateOptions | StateMergeMode = 'patch'
): T {
  const mergeOptions: MergeStateOptions =
    typeof options === 'string' ? { mode: options } : options

  if (isPlainObject(target) && isPlainObject(source)) {
    mergeObject(
      target as Record<PropertyKey, any>,
      source as Record<PropertyKey, any>,
      mergeOptions
    )
  } else if (
    (Array.isArray(target) && Array.isArray(source)) ||
    (target instanceof Set && source instanceof Set) ||
    (target instanceof Map && source instanceof Map)
  ) {
    replaceCollectionContents(target, source)
  }

  return target
}
