import http from 'k6/http';
import { check, sleep } from 'k6';

// Controlled load test safe for free tiers (Render Free + Neon Free + Upstash Free)
// Run locally: k6 run -e BASE_URL=http://localhost:4000 load-tests/k6-smoke.js
const BASE_URL = __ENV.BASE_URL || 'http://localhost:4000';

export const options = {
  stages: [
    { duration: '15s', target: 5 },
    { duration: '30s', target: 10 },
    { duration: '10s', target: 0 },
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'],
    http_req_failed: ['rate<0.01'],
  },
};

export default function () {
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, {
    'health is 200': (r) => r.status === 200,
    'postgres is up': (r) => r.json('postgres') === 'up',
  });

  const root = http.get(`${BASE_URL}/`);
  check(root, {
    'root discovery is 200': (r) => r.status === 200,
  });

  const metrics = http.get(`${BASE_URL}/api/metrics`);
  check(metrics, {
    'metrics accessible (200 or 401 token-protected)': (r) => r.status === 200 || r.status === 401,
  });

  sleep(0.5);
}
