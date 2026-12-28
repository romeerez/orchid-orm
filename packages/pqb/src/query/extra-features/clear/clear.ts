import { isExpression } from '../../expressions/expression';
import { RecordUnknown } from '../../../utils';
import { _clone } from '../../basic-features/clone/clone';
import { isCounterChange } from '../../basic-features/mutate/counter-change';
import { isRelationCondition } from '../../basic-features/where/relation-conditions';

export type ClearStatement =
  | 'with'
  | 'select'
  | 'where'
  | 'union'
  | 'using'
  | 'join'
  | 'group'
  | 'order'
  | 'having'
  | 'limit'
  | 'offset'
  | 'counters';

export class Clear {
  clear<T>(this: T, ...clears: ClearStatement[]): T {
    const q = _clone(this);
    clears.forEach((clear) => {
      if (clear === 'where') {
        // conditions of a relation remain
        const and = q.q.and?.filter(isRelationCondition);
        if (and?.length) q.q.and = and;
        else delete q.q.and;
        delete q.q.or;
      } else if (clear === 'counters') {
        if ('type' in q.q && q.q.type === 'update') {
          q.q.updateData = q.q.updateData?.filter((item) => {
            if (!isExpression(item) && typeof item !== 'function') {
              let removed = false;
              for (const key in item) {
                if (isCounterChange(item[key])) {
                  delete item[key];
                  removed = true;
                }
              }
              if (removed && !Object.keys(item).length) {
                return false;
              }
            }

            return true;
          });
        }
      } else {
        if (clear === 'join' && q.q.joinValueDedup)
          q.q.detachedJoinValues = true;
        delete (q.q as never as RecordUnknown)[clear];
      }
    });
    return q as never;
  }
}
