import { createServer } from 'node:http';

export function startSimulator(port, token) {
  let on = false;
  let temperature = 24;
  let consumption = 100;
  let lastTime = Date.now();

  const server = createServer(async (request, response) => {
    function send(status, value) {
      response.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      response.end(JSON.stringify(value));
    }

    if (request.headers.authorization !== 'Bearer ' + token) return send(401, {});
    const now = Date.now();
    if (on) consumption += (1.3 * (now - lastTime)) / 3_600_000;
    lastTime = now;
    if (request.method === 'GET' && request.url === '/api/states/sensor.simulated_energy') {
      return send(200, { state: consumption.toFixed(5), attributes: { unit_of_measurement: 'kWh' } });
    }
    if (request.method !== 'POST') return send(404, {});
    if (request.url === '/api/services/climate/turn_off') {
      on = false;
      console.log('Simulated AC turned off.');
      return send(200, []);
    }
    if (request.url !== '/api/services/climate/set_temperature') return send(404, {});
    try {
      let payload = '';
      for await (const chunk of request) {
        payload += chunk;
        if (payload.length > 4096) return send(413, {});
      }
      const value = JSON.parse(payload).temperature;
      if (!Number.isFinite(value) || value < 18 || value > 30) return send(400, {});
      on = true;
      temperature = value;
      console.log('Simulated AC target set to ' + temperature + '°C.');
      send(200, []);
    } catch {
      send(400, {});
    }
  });
  return server.listen(port, '127.0.0.1');
}
