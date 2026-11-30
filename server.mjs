import onHeaders from 'on-headers';
import { server } from './build/index.js';

// The adapter serves compiled assets before SvelteKit's request hook runs.
server.server.prependListener('request', (_request, response) => {
  onHeaders(response, () => response.setHeader('Cache-Control', 'no-store'));
});
