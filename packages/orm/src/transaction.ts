import {
  IsolationLevel,
  TransactionOptions,
  AfterCommitStandaloneHook,
} from 'pqb/internal';
import { Db } from 'pqb';

export function transaction<Result>(
  this: { $qb: Db },
  fn: () => PromiseLike<Result>,
): Promise<Result>;
export function transaction<Result>(
  this: { $qb: Db },
  options: IsolationLevel | TransactionOptions,
  fn: () => PromiseLike<Result>,
): Promise<Result>;
export function transaction<Result>(
  this: { $qb: Db },
  fnOrOptions:
    | IsolationLevel
    | TransactionOptions
    | (() => PromiseLike<Result>),
  fn?: () => PromiseLike<Result>,
): Promise<Result> {
  return this.$qb.transaction(
    fnOrOptions as IsolationLevel,
    fn as () => PromiseLike<Result>,
  );
}

export function ensureTransaction<Result>(
  this: { $qb: Db },
  cb: () => Promise<Result>,
): Promise<Result> {
  return this.$qb.ensureTransaction(cb);
}

export function isInTransaction(this: { $qb: Db }): boolean {
  return this.$qb.isInTransaction();
}

export function afterCommit(
  this: { $qb: Db },
  hook: AfterCommitStandaloneHook,
): void {
  this.$qb.afterCommit(hook);
}
