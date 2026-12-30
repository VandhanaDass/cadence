import { isDeepStrictEqual } from 'node:util';

/**
 * Disposable in-memory Mongo-like database used ONLY by the isolated auth E2E
 * backend. It never opens a network connection and is reset between tests.
 */

type Doc = Record<string, unknown>;
type Filter = Record<string, unknown>;
type Update = Record<string, unknown>;
type SortSpec = Record<string, 1 | -1>;

export interface MemoryCollection {
  createIndex(spec: unknown, options?: { name?: string }): Promise<string>;
  findOne(filter?: Filter, options?: unknown): Promise<Doc | null>;
  find(filter?: Filter, options?: unknown): MemoryCursor;
  insertOne(doc: Doc): Promise<{ acknowledged: boolean; insertedId: unknown }>;
  updateOne(
    filter: Filter,
    update: Update
  ): Promise<{ acknowledged: boolean; matchedCount: number; modifiedCount: number }>;
  updateMany(
    filter: Filter,
    update: Update
  ): Promise<{ acknowledged: boolean; matchedCount: number; modifiedCount: number }>;
  deleteOne(filter: Filter): Promise<{ acknowledged: boolean; deletedCount: number }>;
  deleteMany(filter: Filter): Promise<{ acknowledged: boolean; deletedCount: number }>;
  findOneAndUpdate(filter: Filter, update: Update, options?: unknown): Promise<Doc | null>;
  countDocuments(filter?: Filter): Promise<number>;
}

export interface MemoryCursor {
  sort(spec?: SortSpec): MemoryCursor;
  skip(count: number): MemoryCursor;
  limit(count: number): MemoryCursor;
  project(spec?: unknown): MemoryCursor;
  toArray(): Promise<Doc[]>;
}

export interface MemoryDb {
  collection(name: string): MemoryCollection;
  reset(): void;
}

function isRecord(value: unknown): value is Doc {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function clone<T>(value: T): T {
  return structuredClone(value);
}

function valuesAtPath(doc: Doc, path: string): unknown[] {
  const segments = path.split('.');
  let current: unknown[] = [doc];

  for (const segment of segments) {
    const next: unknown[] = [];
    for (const value of current) {
      if (Array.isArray(value)) {
        for (const item of value) {
          if (isRecord(item) && segment in item) {
            next.push(item[segment]);
          }
        }
      } else if (isRecord(value) && segment in value) {
        next.push(value[segment]);
      }
    }
    current = next;
  }

  return current;
}

function flattenCandidateValues(values: unknown[]): unknown[] {
  const flattened: unknown[] = [];
  for (const value of values) {
    if (Array.isArray(value)) {
      flattened.push(...value);
    } else {
      flattened.push(value);
    }
  }
  return flattened;
}

function compareValues(left: unknown, right: unknown): number | null {
  if (typeof left === 'number' && typeof right === 'number') {
    return left - right;
  }
  if (typeof left === 'string' && typeof right === 'string') {
    return left < right ? -1 : left > right ? 1 : 0;
  }
  return null;
}

function matchesCondition(values: unknown[], condition: unknown): boolean {
  const candidates = flattenCandidateValues(values);

  if (isRecord(condition)) {
    const operatorKeys = Object.keys(condition).filter((key) => key.startsWith('$'));
    if (operatorKeys.length > 0) {
      for (const op of operatorKeys) {
        const operand = condition[op];
        switch (op) {
          case '$eq':
            if (!candidates.some((value) => isDeepStrictEqual(value, operand))) return false;
            break;
          case '$ne':
            if (candidates.some((value) => isDeepStrictEqual(value, operand))) return false;
            break;
          case '$in': {
            const list = Array.isArray(operand) ? operand : [];
            if (!candidates.some((value) => list.some((item) => isDeepStrictEqual(value, item)))) {
              return false;
            }
            break;
          }
          case '$nin': {
            const list = Array.isArray(operand) ? operand : [];
            if (candidates.some((value) => list.some((item) => isDeepStrictEqual(value, item)))) {
              return false;
            }
            break;
          }
          case '$exists': {
            const exists = values.length > 0;
            if (exists !== Boolean(operand)) return false;
            break;
          }
          case '$gt':
          case '$gte':
          case '$lt':
          case '$lte': {
            const matched = candidates.some((value) => {
              const comparison = compareValues(value, operand);
              if (comparison === null) return false;
              if (op === '$gt') return comparison > 0;
              if (op === '$gte') return comparison >= 0;
              if (op === '$lt') return comparison < 0;
              return comparison <= 0;
            });
            if (!matched) return false;
            break;
          }
          case '$regex': {
            const pattern =
              operand instanceof RegExp
                ? operand
                : new RegExp(String(operand), typeof condition.$options === 'string' ? condition.$options : '');
            if (!candidates.some((value) => pattern.test(String(value ?? '')))) return false;
            break;
          }
          case '$not':
            if (matchesCondition(values, operand)) return false;
            break;
          default:
            break;
        }
      }
      return true;
    }
  }

  return candidates.some((value) => isDeepStrictEqual(value, condition));
}

function matchesFilter(doc: Doc, filter: Filter): boolean {
  const entries = Object.entries(filter);
  if (entries.length === 0) return true;

  for (const [key, condition] of entries) {
    if (key === '$or') {
      if (!Array.isArray(condition)) return false;
      if (!condition.some((sub) => isRecord(sub) && matchesFilter(doc, sub))) return false;
      continue;
    }
    if (key === '$and') {
      if (!Array.isArray(condition)) return false;
      if (!condition.every((sub) => isRecord(sub) && matchesFilter(doc, sub))) return false;
      continue;
    }
    if (key === '$text') {
      const search = isRecord(condition) ? String(condition.$search ?? '').toLowerCase() : '';
      const haystack = `${String(doc.title ?? '')} ${String(doc.artistName ?? '')}`.toLowerCase();
      if (!haystack.includes(search)) return false;
      continue;
    }
    const values = valuesAtPath(doc, key);
    if (!matchesCondition(values, condition)) return false;
  }

  return true;
}

function getValueAtPath(doc: Doc, path: string): unknown {
  const segments = path.split('.');
  let current: unknown = doc;
  for (const segment of segments) {
    if (!isRecord(current)) return undefined;
    current = current[segment];
  }
  return current;
}

function setValueAtPath(doc: Doc, path: string, value: unknown): void {
  const segments = path.split('.');
  let current: Doc = doc;
  for (let index = 0; index < segments.length - 1; index += 1) {
    const segment = segments[index]!;
    const next = current[segment];
    if (!isRecord(next)) {
      const created: Doc = {};
      current[segment] = created;
      current = created;
    } else {
      current = next;
    }
  }
  const leaf = segments[segments.length - 1]!;
  current[leaf] = clone(value);
}

function setPositionalValue(
  doc: Doc,
  path: string,
  value: unknown,
  filter: Filter
): boolean {
  const segments = path.split('.');
  const positionalIndex = segments.indexOf('$');
  if (positionalIndex <= 0) return false;

  const baseSegments = segments.slice(0, positionalIndex);
  const suffixSegments = segments.slice(positionalIndex + 1);
  const basePath = baseSegments.join('.');
  const array = getValueAtPath(doc, basePath);
  if (!Array.isArray(array)) return false;

  const basePrefix = `${basePath}.`;
  const elementConditions = Object.entries(filter).filter(
    ([key]) => key.startsWith(basePrefix) && !key.slice(basePrefix.length).includes('$')
  );

  const arrayIndex = array.findIndex((element) => {
    if (!isRecord(element)) return false;
    return elementConditions.every(([key, condition]) => {
      const subPath = key.slice(basePrefix.length);
      return matchesCondition(valuesAtPath(element, subPath), condition);
    });
  });

  if (arrayIndex < 0) return false;
  const element = array[arrayIndex];
  if (!isRecord(element)) return false;

  if (suffixSegments.length === 0) {
    array[arrayIndex] = clone(value);
  } else {
    setValueAtPath(element, suffixSegments.join('.'), value);
  }
  return true;
}

function applyUpdate(doc: Doc, update: Update, filter: Filter): void {
  const set = update.$set;
  if (isRecord(set)) {
    for (const [key, value] of Object.entries(set)) {
      if (key.includes('.$.')) {
        if (!setPositionalValue(doc, key, value, filter)) {
          setValueAtPath(doc, key, value);
        }
      } else {
        setValueAtPath(doc, key, value);
      }
    }
  }

  const push = update.$push;
  if (isRecord(push)) {
    for (const [key, value] of Object.entries(push)) {
      const existing = getValueAtPath(doc, key);
      const next = Array.isArray(existing) ? existing : [];
      if (isRecord(value) && Array.isArray(value.$each)) {
        next.push(...clone(value.$each));
      } else {
        next.push(clone(value));
      }
      setValueAtPath(doc, key, next);
    }
  }

  const inc = update.$inc;
  if (isRecord(inc)) {
    for (const [key, value] of Object.entries(inc)) {
      const existing = getValueAtPath(doc, key);
      const base = typeof existing === 'number' ? existing : 0;
      setValueAtPath(doc, key, base + Number(value));
    }
  }
}

function compareForSort(left: unknown, right: unknown): number {
  if (typeof left === 'number' && typeof right === 'number') return left - right;
  const leftText = String(left ?? '');
  const rightText = String(right ?? '');
  return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
}

export function createAuthMemoryDb(): MemoryDb {
  const stores = new Map<string, Doc[]>();

  function getStore(name: string): Doc[] {
    let store = stores.get(name);
    if (!store) {
      store = [];
      stores.set(name, store);
    }
    return store;
  }

  function makeCollection(name: string): MemoryCollection {
    const makeCursor = (rows: Doc[]): MemoryCursor => {
      let working = [...rows];
      const cursor: MemoryCursor = {
        sort(spec: SortSpec = {}) {
          const entries = Object.entries(spec);
          working = [...working].sort((left, right) => {
            for (const [field, direction] of entries) {
              const comparison = compareForSort(
                getValueAtPath(left, field),
                getValueAtPath(right, field)
              );
              if (comparison !== 0) return direction === -1 ? -comparison : comparison;
            }
            return 0;
          });
          return cursor;
        },
        skip(count: number) {
          working = working.slice(Math.max(0, count));
          return cursor;
        },
        limit(count: number) {
          working = working.slice(0, Math.max(0, count));
          return cursor;
        },
        project() {
          return cursor;
        },
        async toArray() {
          return working.map((doc) => clone(doc));
        },
      };
      return cursor;
    };

    return {
      async createIndex(_spec, options) {
        return options?.name ?? 'idx';
      },
      async findOne(filter = {}) {
        const hit = getStore(name).find((doc) => matchesFilter(doc, filter));
        return hit ? clone(hit) : null;
      },
      find(filter = {}) {
        const rows = getStore(name)
          .filter((doc) => matchesFilter(doc, filter))
          .map((doc) => clone(doc));
        return makeCursor(rows);
      },
      async insertOne(doc) {
        getStore(name).push(clone(doc));
        return { acknowledged: true, insertedId: doc._id };
      },
      async updateOne(filter, update) {
        const target = getStore(name).find((doc) => matchesFilter(doc, filter));
        if (!target) return { acknowledged: true, matchedCount: 0, modifiedCount: 0 };
        applyUpdate(target, update, filter);
        return { acknowledged: true, matchedCount: 1, modifiedCount: 1 };
      },
      async updateMany(filter, update) {
        const targets = getStore(name).filter((doc) => matchesFilter(doc, filter));
        for (const target of targets) {
          applyUpdate(target, update, filter);
        }
        return {
          acknowledged: true,
          matchedCount: targets.length,
          modifiedCount: targets.length,
        };
      },
      async deleteOne(filter) {
        const store = getStore(name);
        const index = store.findIndex((doc) => matchesFilter(doc, filter));
        if (index < 0) return { acknowledged: true, deletedCount: 0 };
        store.splice(index, 1);
        return { acknowledged: true, deletedCount: 1 };
      },
      async deleteMany(filter) {
        const store = getStore(name);
        const remaining = store.filter((doc) => !matchesFilter(doc, filter));
        const deletedCount = store.length - remaining.length;
        stores.set(name, remaining);
        return { acknowledged: true, deletedCount };
      },
      async findOneAndUpdate(filter, update, options) {
        const target = getStore(name).find((doc) => matchesFilter(doc, filter));
        if (!target) return null;
        const before = clone(target);
        applyUpdate(target, update, filter);
        const returnBefore =
          isRecord(options) && String(options.returnDocument ?? '') === 'before';
        return returnBefore ? before : clone(target);
      },
      async countDocuments(filter = {}) {
        return getStore(name).filter((doc) => matchesFilter(doc, filter)).length;
      },
    };
  }

  return {
    collection(name: string) {
      return makeCollection(name);
    },
    reset() {
      stores.clear();
    },
  };
}
