import { proxyControlPost } from '../../../lib/backendBridge';

export async function POST(request) {
  return proxyControlPost('/api/permission', request);
}
