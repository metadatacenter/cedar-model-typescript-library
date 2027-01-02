/**
 * A view of an object, for a serializer to read, that lists the given keys first and in that order, then
 * the object's other keys in the order it lists them. A JavaScript object lists an array-index key, such
 * as `51`, first and in numeric order, whatever order it was given in, so only a view can state another
 * order. The object itself stays an ordinary one, and the view reads its keys when it is made.
 */
export function orderedView<T extends object>(value: T, keys: readonly string[]): T {
  const preferred = [...new Set(keys)];
  return new Proxy(value, {
    ownKeys(target) {
      const current = Reflect.ownKeys(target);
      const present = new Set(current);
      const order: (string | symbol)[] = [];
      for (const key of preferred) {
        if (present.has(key)) {
          order.push(key);
          present.delete(key);
        }
      }
      for (const key of current) {
        if (present.has(key)) order.push(key);
      }
      return order;
    },
  });
}
