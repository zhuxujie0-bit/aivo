import assert from "node:assert/strict";
import test from "node:test";
import { KeyedMutex } from "@/lib/service-media/keyed-mutex";

function deferred(): { promise: Promise<void>; resolve: () => void } {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

test("the same job is serialized while different jobs can settle concurrently", async () => {
  const mutex = new KeyedMutex();
  const firstStarted = deferred();
  const releaseFirst = deferred();
  const order: string[] = [];

  const first = mutex.run("job-a", async () => {
    order.push("first-start");
    firstStarted.resolve();
    await releaseFirst.promise;
    order.push("first-end");
  });
  await firstStarted.promise;

  const sameJob = mutex.run("job-a", async () => {
    order.push("same-job");
  });
  const otherJob = mutex.run("job-b", async () => {
    order.push("other-job");
  });

  await otherJob;
  assert.deepEqual(order, ["first-start", "other-job"]);
  releaseFirst.resolve();
  await Promise.all([first, sameJob]);
  assert.deepEqual(order, ["first-start", "other-job", "first-end", "same-job"]);
  assert.equal(mutex.activeKeyCount, 0);
});

test("a failed settlement releases its job key and does not leak mutex entries", async () => {
  const mutex = new KeyedMutex();

  await assert.rejects(
    mutex.run("job-error", async () => {
      throw new Error("settlement failed");
    }),
    /settlement failed/,
  );
  assert.equal(mutex.activeKeyCount, 0);

  const result = await mutex.run("job-error", async () => "recovered");
  assert.equal(result, "recovered");
  assert.equal(mutex.activeKeyCount, 0);
});
