import url from 'node:url';
import path from 'node:path';
import { SingleSqlItem } from './query';

export type UnionToIntersection<U> =
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  (U extends any ? (x: U) => void : never) extends (x: infer I) => void
    ? I
    : never;

// It may be a value or an array of such values.
export type MaybeArray<T> = T | T[];

export type MaybePromise<T> = T | Promise<T>;

export interface FnUnknownToUnknown {
  (a: unknown): unknown;
}

// Utility type to store info to know which keys are available.
// Use it for cases where you'd want to pick a string union,
// this record type solves the same use case, but is better at handling the empty case.
export interface RecordKeyTrue {
  [K: string]: true;
}

export interface RecordString {
  [K: string]: string;
}

export interface RecordStringOrNumber {
  [K: string]: string | number;
}

export interface RecordOptionalString {
  [K: string]: string | undefined;
}

export interface RecordUnknown {
  [K: string]: unknown;
}

export interface RecordBoolean {
  [K: string]: boolean;
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type ShallowSimplify<T> = T extends any ? { [K in keyof T]: T[K] } : T;

/**
 * Merge methods from multiple class into another class.
 * @param derivedCtor - target class to merge methods into
 * @param constructors - classes to merge methods from
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function applyMixins(targetClass: any, mixinClasses: any[]) {
  const target = targetClass.prototype;
  for (const mixinClass of mixinClasses) {
    for (const key of Object.getOwnPropertyNames(mixinClass.prototype)) {
      if (key !== 'constructor') {
        target[key] = mixinClass.prototype[key];
      }
    }
  }
}

/**
 * Join array of strings with '', ignoring empty strings, false, undefined.
 * @param strings - array of strings, or false, or undefined
 */
export const joinTruthy = (...strings: (string | false | undefined)[]) => {
  return strings.filter((string) => string).join('');
};

/**
 * When array is passed, it is returned as is, otherwise, returns a new array with the provided value.
 * @param item - array or a value to turn into array
 */
export const toArray = <T>(item: T) =>
  (Array.isArray(item) ? item : [item]) as unknown as T extends unknown[]
    ? T
    : [T];

// Shared doing nothing function
export const noop = () => {};

export const returnArg = <T>(a: T) => a;

export type EmptyObject = {};
// Shared empty object to avoid unnecessary allocations
export const emptyObject = {};

// Type of empty array
export type EmptyTuple = [];
// Shared empty array to avoid unnecessary allocations
export const emptyArray = [];

/**
 * Push a value into an array in the object if it's defined, or set a new array with a single value into the object.
 * Does not mutate the array.
 *
 * @param obj - object that can contain the array by the key
 * @param key - key to access an array in the object
 * @param value - value to push into the array
 */
export const pushOrNewArrayToObjectImmutable = (
  obj: object,
  key: string | number,
  value: unknown,
) => {
  (obj as RecordUnknown)[key] = (obj as RecordUnknown)[key]
    ? [...((obj as RecordUnknown)[key] as unknown[]), value]
    : [value];
};

/**
 * Set value into the object in data, create the object if it doesn't yet exist.
 * Does not mutate the object.
 *
 * @param q - object
 * @param object - query data key to get the object
 * @param key - object key to set the value into
 * @param value - value to set by the key
 */
export const setObjectValueImmutable = <T>(
  q: T,
  object: string,
  key: PropertyKey,
  value: unknown,
): T => {
  (q as RecordUnknown)[object] = {
    ...((q as RecordUnknown)[object] as RecordUnknown),
    [key]: value,
  };
  return q;
};

export const spreadObjectValues = (
  q: object,
  object: string,
  value: RecordUnknown,
) => {
  (q as RecordUnknown)[object] = {
    ...((q as RecordUnknown)[object] as RecordUnknown),
    ...value,
  };
};

/**
 * Push value into an array if it's defined, or return a new array with a single value.
 * @param arr - array to push into, or `undefined`
 * @param value - value to push into the array
 */
export const pushOrNewArray = <Arr extends unknown[]>(
  arr: Arr | undefined,
  value: Arr[number],
): Arr => {
  if (arr) {
    arr.push(value);
    return arr;
  } else {
    return [value] as Arr;
  }
};

/**
 * Concatenates two optional arrays, allocating a new array only when both are defined.
 */
export const concatOptionalArrays = <T>(
  a: T[] | undefined,
  b: T[] | undefined,
): T[] | undefined => (a && b ? [...a, ...b] : a || b);

/**
 * For code generation: quote a string with a single quote, escape characters.
 * @param s - string to quote
 */
export const singleQuote = (s: string) => {
  return `'${s.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
};

/**
 * For code generation: escape text for use inside a template literal.
 * @param s - string to escape
 */
export const escapeTemplateLiteral = (s: string) => {
  // JS reads an unescaped `\r` in a template literal as `\n`
  return s.replace(/\\|`|\$(?={)/g, '\\$&').replaceAll('\r', '\\r');
};

/**
 * For code generation: quote string with a backtick, escape characters.
 * @param s - string to quote
 */
export const backtickQuote = (s: string) => {
  return `\`${escapeTemplateLiteral(s)}\``;
};

/**
 * For code generation: stringify array of strings using a single quote.
 * @param arr
 */
export const singleQuoteArray = (arr: string[]) => {
  return `[${arr.map(singleQuote).join(', ')}]`;
};

/**
 * For code generation: some strings must be quoted when used as an object key.
 * This function quotes the strings when needed.
 * @param key - object key to quote
 * @param toCamel - change to camel case
 */
export const quoteObjectKey = (key: string, toCamel: boolean | undefined) => {
  if (toCamel) key = toCamelCase(key);
  return /^[a-zA-Z_$][\w$]*$/.test(key) ? key : singleQuote(key);
};

/**
 * Check if the object has no values that are not `undefined`.
 * @param obj
 */
export const isObjectEmpty = (obj: object) => !objectHasValues(obj);

/**
 * Check if the object has at least one value that is not `undefined`.
 * Nulls counts.
 * @param obj - any object
 */
export const objectHasValues = (obj?: object) => {
  if (!obj) return false;
  for (const key in obj) {
    if (obj[key as keyof typeof obj] !== undefined) return true;
  }
  return false;
};

/**
 * If we simply log file path as it is, it may be not clickable in the terminal.
 * On Windows, it is clickable as it is, so it is returned as is.
 * On Linux (at least in my JetBrains editor terminal) it's transformed to URL format to be clickable.
 * @param path - file path
 */
export const pathToLog = (path: string) => {
  return process.platform === 'win32'
    ? path
    : url.pathToFileURL(path).toString();
};

/**
 * Translate a string to camelCase
 * @param str - string to translate
 */
export const toCamelCase = (str: string) => {
  return str
    .replace(/^_+/g, '')
    .replace(/_+./g, (a) => a[a.length - 1].toUpperCase())
    .replace(/_+$/g, '');
};

/**
 * Translate a string to a PascalCase
 * @param str - string to translate
 */
export const toPascalCase = (str: string) => {
  const camel = toCamelCase(str);
  return camel[0].toUpperCase() + camel.slice(1);
};

/**
 * Translate a string to a snake_case.
 * @param str - string to translate
 */
export const toSnakeCase = (str: string) => {
  return str.replace(/[A-Z]/g, (a, i) => `${i ? '_' : ''}${a.toLowerCase()}`);
};

/**
 * Compare two values deeply.
 * undefined and empty object are considered to be equal.
 * @param a - any value
 * @param b - any value
 */
export const deepCompare = (a: unknown, b: unknown): boolean => {
  if (a === b) return true;

  if (typeof a !== typeof b) {
    if (a === undefined && typeof b === 'object') {
      a = emptyObject;
    } else if (typeof a === 'object' && b === undefined) {
      b = emptyObject;
    } else {
      return false;
    }
  }

  if (typeof a === 'object') {
    if (a === null) {
      return b === null;
    }

    if (Array.isArray(a)) {
      if (!Array.isArray(b) || a.length !== b.length) {
        return false;
      }

      return a.every((item, i) => deepCompare(item, (b as unknown[])[i]));
    }

    if (a instanceof Date && b instanceof Date) {
      return a.getTime() === b.getTime();
    }

    for (const key in a) {
      if (!deepCompare((a as RecordUnknown)[key], (b as RecordUnknown)[key])) {
        return false;
      }
    }

    for (const key in b as RecordUnknown) {
      if (!(key in a) && (b as RecordUnknown)[key] !== undefined) {
        return false;
      }
    }

    return true;
  }

  return a === b;
};

/**
 * Returns a relative path to use as an `import` source to import one file from another.
 * @param from - TS file where we want to place the `import`
 * @param to - TS file that we're importing
 */
export const getImportPath = (from: string, to: string) => {
  const rel = path
    .relative(path.dirname(from), to)
    .split(path.sep)
    .join(path.posix.sep);

  const importPath =
    rel.startsWith('./') || rel.startsWith('../') ? rel : `./${rel}`;

  return importPath.replace(/\.[tj]s$/, '');
};

/**
 * Get stack trace to collect info about who called the function
 */
export const getStackTrace = (): NodeJS.CallSite[] | undefined => {
  let stack: NodeJS.CallSite[] | undefined;
  const original = Error.prepareStackTrace;
  Error.prepareStackTrace = (_, s) => (stack = s as NodeJS.CallSite[]);
  new Error().stack;
  Error.prepareStackTrace = original;
  return stack;
};

/**
 * Get a file path of the function which called the function which called this `getCallerFilePath`.
 * Determines file path by error stack trace, skips any paths that are located in `node_modules`.
 * @param stack - optionally provide an existing stack trace
 */
export const getCallerFilePath = (
  stack = getStackTrace(),
): string | undefined => {
  if (stack) {
    const coreLibFile = stack[0]?.getFileName();
    let i = 1;
    if (stack[1]?.getFileName() === coreLibFile) {
      i++;
    }
    // other orchid library that called the function in this file
    const libFile = stack[i]?.getFileName();
    const libDir = libFile && path.dirname(libFile);
    for (; i < stack.length; i++) {
      const item = stack[i];
      let file = item.getFileName();
      if (
        !file ||
        // skip files in the caller orchid library
        path.dirname(file) === libDir ||
        // skip any files in the node_modules
        /\bnode_modules\b/.test(file)
      ) {
        continue;
      }

      // on Windows with ESM file is file:///C:/path/to/file.ts
      // it is not a valid URL
      if (/file:\/\/\/\w+:\//.test(file)) {
        file = decodeURI(file.slice(8));
      } else {
        try {
          file = new URL(file).pathname;
        } catch {}
      }

      return file;
    }
  }

  return;
};

/**
 * Call function passing `this` as an argument,
 * micro-optimization for `map` and `forEach` to not define temporary inline function
 * ```ts
 * arrayOfFns.map(callWithThis, argument)
 * ```
 * @param cb
 */
export const callWithThis = function <T, R>(this: T, cb: (arg: T) => R): R {
  return cb(this);
};

export const pick = <T, Keys extends keyof T>(
  obj: T,
  keys: Keys[],
): Pick<T, Keys> => {
  const res = {} as T;
  for (const key of keys) {
    res[key] = obj[key];
  }
  return res;
};

export const omit = <T, Keys extends keyof T>(
  obj: T,
  keys: Keys[],
): Omit<T, Keys> => {
  const res = { ...obj };
  for (const key of keys) {
    delete res[key];
  }
  return res;
};

export const addValue = (values: unknown[], value: unknown) => {
  values.push(value);
  return `$${values.length}`;
};

/**
 * Removes the table name from a column name such as `table.column`, if it's there.
 */
export const stripTableName = (column: string): string => {
  const index = column.indexOf('.');
  return index === -1 ? column : column.slice(index + 1);
};

export const getFreeAlias = (
  obj: RecordUnknown | undefined,
  as: string,
): string => {
  if (obj?.[as]) {
    let suffix = 2;
    let name;
    while (obj[(name = as + suffix)]) {
      suffix++;
    }
    as = name;
  }
  return as;
};

export const setFreeAlias = (
  obj: RecordUnknown,
  as: string,
  value: unknown,
): string => {
  const key = getFreeAlias(obj, as);
  obj[key] = value;
  return key;
};

export const getFreeSetAlias = (
  set: Set<string>,
  as: string,
  start = 2,
): string => {
  if (set.has(as)) {
    let suffix = start;
    let name;
    while (set.has((name = as + suffix))) {
      suffix++;
    }
    as = name;
  }
  return as;
};

export const exhaustive = (_: never) => {
  throw new Error('Condition was not exhaustive');
};

export const pluralize = (w: string, count: number, append = 's') => {
  return count === 1 ? w : w + append;
};

export const isIterable = (x: unknown): x is Iterable<unknown> =>
  !!(
    x &&
    typeof x === 'object' &&
    typeof x[Symbol.iterator as never] === 'function'
  );

export const colors = {
  yellow: (s: string) => `\x1b[33m${s}\x1b[0m`,
  green: (s: string) => `\x1b[32m${s}\x1b[0m`,
  red: (s: string) => `\x1b[31m${s}\x1b[0m`,
  blue: (s: string) => `\x1b[34m${s}\x1b[0m`,
  bright: (s: string) => `\x1b[1m${s}\x1b[0m`,
  blueBold: (s: string) => `\x1b[1m\x1b[34m${s}\x1b[0m`,
  yellowBold: (s: string) => `\x1b[1m\x1b[33m${s}\x1b[0m`,
  greenBold: (s: string) => `\x1b[1m\x1b[32m${s}\x1b[0m`,
  pale: (s: string) => `\x1b[2m${s}\x1b[0m`,
};

export const commitSql: SingleSqlItem = {
  text: 'COMMIT',
};

export const rollbackSql: SingleSqlItem = {
  text: 'ROLLBACK',
};

export const quoteIdentifier = (role: string): string => {
  return `"${role.replace(/"/g, '""')}"`;
};
