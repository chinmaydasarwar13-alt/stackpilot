import cluster from 'node:cluster';
import os from 'node:os';
import { config } from './config.mjs';
import { createStackPilotServer } from './index.mjs';

const workerCount = Math.max(
  1,
  Number(process.env.WEB_CONCURRENCY) || Math.min(os.availableParallelism(), 4)
);

if (cluster.isPrimary) {
  console.log(`[stackpilot-cluster] Primary PID ${process.pid} spawning ${workerCount} stateless workers...`);

  for (let i = 0; i < workerCount; i++) {
    cluster.fork({ INSTANCE_ID: `worker-${i + 1}` });
  }

  let shuttingDown = false;
  cluster.on('exit', (worker, code, signal) => {
    if (shuttingDown) return;
    console.warn(`[stackpilot-cluster] Worker ${worker.process.pid} exited (code=${code}, signal=${signal}). Restarting...`);
    cluster.fork();
  });

  const shutdown = (sig) => {
    shuttingDown = true;
    console.log(`[stackpilot-cluster] Received ${sig}; draining workers gracefully...`);
    for (const id in cluster.workers) {
      cluster.workers[id]?.process.kill('SIGTERM');
    }
    setTimeout(() => process.exit(0), 5000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
} else {
  const { server } = createStackPilotServer();
  server.listen(config.port, () => {
    console.log(
      `[stackpilot-worker] ${process.env.INSTANCE_ID || process.pid} listening on :${config.port}`
    );
  });
  process.on('SIGTERM', () => {
    server.close(() => process.exit(0));
  });
}
