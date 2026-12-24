import {
  backtickQuote,
  MaybeArray,
  pathToLog,
  pushOrNewArray,
  quoteObjectKey,
  singleQuote,
  toSnakeCase,
} from './utils';
import url from 'url';
import { assertType } from 'test-utils';

describe('utils', () => {
  describe('MaybeArray', () => {
    it('should turn a type into union of T | T[]', () => {
      assertType<MaybeArray<number>, number | number[]>();
    });
  });

  describe('pushOrNewArray', () => {
    it('should return new array with value when array is not provided', () => {
      const arr: number[] | undefined = undefined;

      expect(pushOrNewArray(arr, 123)).toEqual([123]);
    });

    it('should push value to array when array is provided', () => {
      const arr: number[] | undefined = [];

      expect(pushOrNewArray(arr, 123)).toEqual([123]);
    });
  });

  describe('singleQuote', () => {
    it('should put string into single quotes, escape single quotes and backslashes', () => {
      expect(singleQuote(`ko`)).toBe(`'ko'`);
      expect(singleQuote(`k'o`)).toBe(`'k\\'o'`);
      expect(singleQuote(`k\\'o`)).toBe(`'k\\\\\\'o'`);
    });
  });

  describe('backtickQuote', () => {
    it('should wrap a string in backticks and escape backticks, backslashes, interpolation markers, and carriage returns', () => {
      expect(backtickQuote('ko')).toBe('`ko`');
      expect(backtickQuote('k`o')).toBe('`k\\`o`');
      expect(backtickQuote('^\\d+$')).toBe('`^\\\\d+$`');
      expect(backtickQuote('$1 ${ko}')).toBe('`$1 \\${ko}`');
      expect(backtickQuote('k\r\no')).toBe('`k\\r\no`');
    });
  });

  describe('quoteObjectKey', () => {
    it('should leave simple key unquoted', () => {
      expect(quoteObjectKey('Abc123', false)).toBe('Abc123');
      expect(quoteObjectKey('_', false)).toBe('_');
    });

    it('should surround a key with special characters with single quotes', () => {
      expect(quoteObjectKey('123', false)).toBe(`'123'`);
      expect(quoteObjectKey('&', false)).toBe(`'&'`);
    });

    it('should change key to camelCase when needed', () => {
      expect(quoteObjectKey('a_b_c', true)).toBe(`aBC`);
    });
  });

  describe('toSnakeCase', () => {
    it('should not prefix the first capital letter with underscore', () => {
      expect(toSnakeCase('User')).toBe('user');
      expect(toSnakeCase('SnakeName')).toBe('snake_name');
      expect(toSnakeCase('defaultName')).toBe('default_name');
    });
  });

  describe('pathToLog', () => {
    it(`should convert path to file url so it is clickable in my terminal`, () => {
      expect(pathToLog('path')).toBe(url.pathToFileURL('path').toString());
    });

    it('should leave path as is on windows because it looks weird when turned to url', () => {
      Object.defineProperty(process, 'platform', {
        value: 'win32',
      });
      expect(pathToLog('path')).toBe('path');
    });
  });
});
