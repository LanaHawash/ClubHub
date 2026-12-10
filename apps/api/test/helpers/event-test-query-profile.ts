import { performance } from 'node:perf_hooks';
import { Client } from 'pg';

export function startEventTestQueryProfile() {
  const original = Object.getOwnPropertyDescriptor(Client.prototype, 'query')!
    .value as Client['query'];
  const started = performance.now();
  const statements = new Map<string, number>();
  const queued: string[] = [];
  let count = 0;
  let queryMs = 0;
  let fixtureMs = 0;
  let fixtureQueries = 0;
  const instrumented = function (this: Client, ...args: unknown[]): unknown {
    const [input] = args as [{ text?: string } | string];
    const sql = typeof input === 'string' ? input : (input?.text ?? '');
    const shape = sql.replace(/\s+/g, ' ').replace(/\$\d+/g, '?');
    const queryStarted = performance.now();
    const result: unknown = Reflect.apply(original, this, args);
    count++;
    statements.set(shape, (statements.get(shape) ?? 0) + 1);
    const driver = this as unknown as { _queryQueue: unknown[] };
    if (driver._queryQueue.length > 1 && queued.length < 12) {
      queued.push(
        shape
          .match(/(?:FROM|JOIN) (?:\x22public\x22\.)?\x22\w+\x22/g)
          ?.join(' ') ?? shape.split(' ')[0],
      );
    }
    if (result instanceof Promise) {
      const finish = () => {
        queryMs += performance.now() - queryStarted;
      };
      void result.then(finish, finish);
    }
    return result;
  };
  Client.prototype.query = instrumented as typeof original;

  return {
    async fixture<T>(work: () => Promise<T>): Promise<T> {
      const began = performance.now();
      const queries = count;
      try {
        return await work();
      } finally {
        fixtureMs += performance.now() - began;
        fixtureQueries += count - queries;
      }
    },
    report() {
      Client.prototype.query = original;
      return {
        elapsedMs: Math.round(performance.now() - started),
        count,
        queryMs: Math.round(queryMs),
        fixtureMs: Math.round(fixtureMs),
        fixtureQueries,
        queued,
        invitationStatements: [...statements]
          .filter(([sql]) => sql.includes('"EventInvitation"'))
          .reduce((sum, [, occurrences]) => sum + occurrences, 0),
        repeated: [...statements]
          .sort((a, b) => b[1] - a[1])
          .slice(0, 8)
          .map(([sql, n]) => ({
            sql:
              sql
                .match(
                  /(?:FROM|JOIN|UPDATE|INTO) (?:\x22public\x22\.)?\x22\w+\x22/g,
                )
                ?.join(' ') ?? sql.split(' ')[0],
            n,
          })),
      };
    },
  };
}
