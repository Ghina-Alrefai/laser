/* Any other /api/* path: a JSON 404 instead of the app page. */
import { json } from '../../server/lib.js';

export const onRequest = () => json({ error: 'not-found' }, 404);
