/**
 * A view of an object, for a serializer to read, that lists the given keys first and in that order, then
 * the object's other keys in the order it lists them. A JavaScript object lists an array-index key, such
 * as `51`, first and in numeric order, whatever order it was given in, so only a view can state another
 * order. The object itself stays an ordinary one, and the view reads its keys when it is made.
 */
export function orderedView<T extends object>(value: T, keys: readonly string[]): T {
  const order = [...new Set([...keys.filter((key) => Object.hasOwn(value, key)), ...Object.keys(value)])];
  return new Proxy(value, { ownKeys: () => order });
}

/**
 * The keys of several objects in one object, for a serializer to read, listed in the order the objects
 * list them, each object's keys after those of the objects before it. Merging the objects into an
 * ordinary one would list an array-index key first.
 */
export function mergedInOrder<T extends object>(...parts: readonly T[]): T {
  const merged = Object.assign({}, ...parts) as T;
  return orderedView(
    merged,
    parts.flatMap((part) => Object.keys(part)),
  );
}
