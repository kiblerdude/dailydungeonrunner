// One worker of the parallel runs: plays its share of the runs and sends them back. The runs don't depend on each other
// (each one's noise comes from its own number), so who plays which one doesn't change a single result.
import { parentPort, workerData } from 'node:worker_threads';
import { setup, play } from './simulate.mjs';

const ctx = setup(workerData.date, workerData.known);
parentPort.postMessage(workerData.tasks.map((t) => {
  const runs = [];
  for (let k = t.from; k < t.to; k++) runs.push(play(ctx, t.sigma, k));
  return { sigma: t.sigma, from: t.from, runs };
}));
