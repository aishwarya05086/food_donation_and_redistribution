const { spawn } = require('node:child_process');
const fs = require('node:fs');
const net = require('node:net');
const path = require('node:path');
const { validateSecurityEnvironment } = require('../backend/config/security');

const root = path.resolve(__dirname, '..');
const envFile = path.join(root, 'backend', '.env');
let stopping = false;

function loadEnvironment() {
  if (fs.existsSync(envFile)) {
    process.loadEnvFile(envFile);
  }
}

function parsePort(value, fallback, name) {
  const port = value ? Number(value) : fallback;
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be a valid TCP port between 1 and 65535.`);
  }
  return port;
}

function isPortAvailable(port) {
  return new Promise((resolve) => {
    const probe = net.createServer();
    probe.once('error', () => resolve(false));
    probe.listen(port, '0.0.0.0', () => {
      probe.close(() => resolve(true));
    });
  });
}

async function findAvailablePort(startPort, attempts = 50) {
  for (let offset = 0; offset < attempts; offset += 1) {
    const port = startPort + offset;
    if (port <= 65535 && await isPortAvailable(port)) return port;
  }
  throw new Error(`No free port found starting at ${startPort}; existing processes were left untouched.`);
}

async function inspectExistingBackend(port) {
  try {
    const healthResponse = await fetch(`http://127.0.0.1:${port}/api/health`, {
      signal: AbortSignal.timeout(1500)
    });
    if (!healthResponse.ok) return { kind: 'unknown' };

    const health = await healthResponse.json();
    if (!String(health.system || '').startsWith('ZERO HUNGER HUB')) {
      return { kind: 'other' };
    }

    const geocodeResponse = await fetch(`http://127.0.0.1:${port}/api/location/geocode`, {
      signal: AbortSignal.timeout(1500)
    });
    return {
      kind: 'zero-hunger-hub',
      hasGeocoding: geocodeResponse.status === 400
    };
  } catch {
    return { kind: 'unknown' };
  }
}

async function resolveBackend() {
  const preferredPort = parsePort(process.env.PORT, 5000, 'PORT');
  if (await isPortAvailable(preferredPort)) {
    return { port: preferredPort, start: true, preferredPort };
  }

  const existing = await inspectExistingBackend(preferredPort);
  if (existing.kind === 'zero-hunger-hub') {
    if (existing.hasGeocoding) {
      console.log(`[backend] Reusing the existing Zero Hunger Hub backend at http://localhost:${preferredPort}`);
      return { port: preferredPort, start: false, preferredPort };
    }
    throw new Error(`Port ${preferredPort} is occupied by an older Zero Hunger Hub backend without the geocoding route. Stop it from the terminal where it was started, then run npm start again. It was not terminated.`);
  }

  const port = await findAvailablePort(preferredPort + 1);
  console.warn(`[backend] Port ${preferredPort} is occupied by another or unidentified process. Leaving it untouched and using port ${port}.`);
  return { port, start: true, preferredPort };
}

function stop(children, exitCode) {
  if (stopping) return;
  stopping = true;
  process.exitCode = exitCode;
  children.forEach((child) => {
    if (child.exitCode == null && !child.killed) child.kill();
  });
}

async function main() {
  loadEnvironment();
  validateSecurityEnvironment();

  const backend = await resolveBackend();
  const frontendPreferredPort = parsePort(process.env.FRONTEND_PORT, 5173, 'FRONTEND_PORT');
  const frontendPort = await findAvailablePort(frontendPreferredPort);
  if (frontendPort !== frontendPreferredPort) {
    console.warn(`[frontend] Port ${frontendPreferredPort} is occupied. Leaving its process untouched and using port ${frontendPort}.`);
  }

  const defaultBackendTarget = `http://127.0.0.1:${backend.port}`;
  const backendEnv = {
    ...process.env,
    PORT: String(backend.port)
  };
  const frontendEnv = {
    ...process.env,
    PORT: String(backend.port),
    FRONTEND_PORT: String(frontendPort),
    API_PROXY_TARGET: defaultBackendTarget
  };
  delete frontendEnv.ADMIN_PASSWORD;
  delete frontendEnv.JWT_SECRET;
  const services = [];

  if (backend.start) {
    console.log(`[backend] Starting at http://localhost:${backend.port}`);
    services.push({
      name: 'backend',
      cwd: path.join(root, 'backend'),
      args: ['server.js'],
      env: backendEnv
    });
  }
  services.push({
    name: 'frontend',
    cwd: path.join(root, 'frontend'),
    args: [path.join(root, 'frontend', 'node_modules', 'vite', 'bin', 'vite.js'), '--host', '0.0.0.0'],
    env: frontendEnv
  });

  console.log(`[frontend] Starting at http://localhost:${frontendPort}`);
  const children = [];
  process.on('SIGINT', () => stop(children, 0));
  process.on('SIGTERM', () => stop(children, 0));

  for (const service of services) {
    const child = spawn(process.execPath, service.args, {
      cwd: service.cwd,
      env: service.env,
      stdio: 'inherit'
    });
    children.push(child);
    child.on('error', (error) => {
      console.error(`[${service.name}] failed to start: ${error.message}`);
      stop(children, 1);
    });
    child.on('exit', (code, signal) => {
      if (!stopping) {
        console.error(`[${service.name}] exited (${signal || code}); stopping the services started by this command.`);
        stop(children, code || 1);
      }
    });
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error(`[startup] ${error.message}`);
    process.exitCode = 1;
  });
}

module.exports = {
  findAvailablePort,
  inspectExistingBackend,
  isPortAvailable,
  resolveBackend
};
