const { spawn } = require('node:child_process');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const services = [
  {
    name: 'backend',
    cwd: path.join(root, 'backend'),
    args: ['--watch', 'server.js']
  },
  {
    name: 'frontend',
    cwd: path.join(root, 'frontend'),
    args: [path.join(root, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '0.0.0.0']
  }
];

let stopping = false;
let children = [];

function stop(exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  children.forEach((child) => {
    if (child.exitCode == null && !child.killed) child.kill();
  });
}

children = services.map(({ name, cwd, args }) => {
  const child = spawn(process.execPath, args, {
    cwd,
    env: process.env,
    stdio: 'inherit'
  });

  child.on('error', (error) => {
    console.error(`[${name}] failed to start: ${error.message}`);
    stop(1);
  });

  child.on('exit', (code, signal) => {
    if (!stopping) {
      console.error(`[${name}] exited (${signal || code}); stopping the other service.`);
      stop(code || 1);
    }
  });

  return child;
});

process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));
