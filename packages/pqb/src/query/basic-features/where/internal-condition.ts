import { JoinItemArgs } from '../join/join.sql';
import { WhereSearchItem } from '../../extra-features/search/search.sql';

type WhereJsonPathEqualsItem = [
  leftColumn: string,
  leftPath: string,
  rightColumn: string,
  rightPath: string,
];

interface WhereOnItem {
  joinFrom: WhereOnJoinItem;
  from: string;
  joinTo: WhereOnJoinItem;
  to: string;
  useOuterAliases?: true;
  op?: string;
}

export type WhereOnJoinItem = { table?: string; q: { as?: string } } | string;

type InternalConditionItem =
  | { ON: WhereOnItem | WhereJsonPathEqualsItem }
  | { EXISTS: JoinItemArgs }
  | { SEARCH: WhereSearchItem };

const internalConditionKey = Symbol.for('orchid-orm.internalCondition');

/**
 * Condition that only query methods can add, such as `whereExists`, and not a user of `where`.
 *
 * Its parts are inserted into SQL as is, so it's marked by a symbol, which parsed JSON can't have.
 * The symbol is registered, because an app can load two copies of the library, such as the ESM and the CommonJS build.
 */
export type InternalCondition = InternalConditionItem & {
  [internalConditionKey]: true;
};

/**
 * Marks a new object as {@link InternalCondition}.
 */
export const createInternalCondition = (
  item: InternalConditionItem,
): InternalCondition => {
  (item as InternalCondition)[internalConditionKey] = true;
  return item as InternalCondition;
};

export const isInternalCondition = (item: object): item is InternalCondition =>
  internalConditionKey in item;
