export function resolvePorts() {
  const base = process.env.DEV_PORT_BASE;

  if (base === undefined) {
    return { docs: 4321, 'lantern-harbor': 5173 };
  }

  const firstPort = Number(base);

  if (!/^\d+$/.test(base) || !Number.isInteger(firstPort) || firstPort < 1 || firstPort >= 65535) {
    throw new Error('DEV_PORT_BASE must be a port between 1 and 65534.');
  }

  return { docs: firstPort, 'lantern-harbor': firstPort + 1 };
}

if (import.meta.main) {
  const ports = resolvePorts();
  const [name, ...extra] = process.argv.slice(2);

  if (name === undefined) {
    console.log(JSON.stringify(ports, null, 2));
  } else if (!extra.length && Object.hasOwn(ports, name)) {
    console.log(ports[name]);
  } else {
    console.error('Usage: pnpm ports [docs | lantern-harbor]');
    process.exitCode = 1;
  }
}
