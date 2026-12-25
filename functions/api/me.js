/* GET /api/me → the signed-in user (the middleware answers 401 when signed out). */
import { json } from '../../server/lib.js';

export const onRequestGet = ({ data }) => json({ user: data.user });
