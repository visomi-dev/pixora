export function resolvePorts({ DEV_PORT_BASE: base } = process.env) {
  const defaults = {
    docs: 4321,
    'lantern-harbor': 5173,
    site: 4322,
    gateway: 3000,
    'site-e2e': 14322,
    'gateway-e2e': 13000,
    realtime: 3001,
    redis: 16379,
    'redis-test': 26379,
  };

  if (base === undefined) {
    return defaults;
  }

  const names = Object.keys(defaults);
  const firstPort = Number(base);
  const lastBase = 65536 - names.length;

  if (!/^\d+$/.test(base) || !Number.isInteger(firstPort) || firstPort < 1 || firstPort > lastBase) {
    throw new Error(`DEV_PORT_BASE must be a port between 1 and ${lastBase}.`);
  }

  return Object.fromEntries(names.map((name, offset) => [name, firstPort + offset]));
}

export function validPort(value, name = 'PORT') {
  const port = Number(value);

  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(`${name} must be an integer between 1 and 65535.`);
  }

  return port;
}

if (import.meta.main) {
  const ports = resolvePorts();
  const [name, ...extra] = process.argv.slice(2);

  if (name === undefined) {
    console.log(JSON.stringify(ports, null, 2));
  } else if (!extra.length && Object.hasOwn(ports, name)) {
    console.log(ports[name]);
  } else {
    console.error(`Usage: pnpm ports [${Object.keys(ports).join(' | ')}]`);
    process.exitCode = 1;
  }
}
