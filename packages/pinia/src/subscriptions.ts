import { getCurrentScope, onScopeDispose } from 'vue'
import { _Method } from './types'

export const noop = () => {}

export function addSubscription<T extends _Method>(
  subscriptions: Set<T>,
  callback: T,
  detached?: boolean,
  onCleanup: () => void = noop
) {
  subscriptions.add(callback)

  const removeSubscription = () => {
    const isDel = subscriptions.delete(callback)
    isDel && onCleanup()
  }

  if (!detached && getCurrentScope()) {
    onScopeDispose(removeSubscription)
  }

  return removeSubscription
}

export function triggerSubscriptions<T extends _Method>(
  subscriptions: Set<T>,
  ...args: Parameters<T>
) {
  // Snapshot the callbacks so subscriptions added or removed while dispatching
  // (including a callback unsubscribing itself or another listener) only take
  // effect on the next dispatch and never skip callbacks in this round.
  const callbacks = Array.from(subscriptions)
  const errors: unknown[] = []

  for (const callback of callbacks) {
    try {
      callback(...args)
    } catch (error) {
      // Isolate each callback: a throwing listener must not prevent the rest
      // of the subscribers from receiving this dispatch.
      errors.push(error)
    }
  }

  // Report every collected error once, after all callbacks have run.
  if (errors.length === 1) {
    throw errors[0]
  }
  if (errors.length > 1) {
    throw new AggregateError(
      errors,
      'One or more subscription callbacks threw an error'
    )
  }
}
