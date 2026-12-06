// Point d'entrée unique de l'API sur Vercel.
// vercel.json redirige toutes les adresses /api/... vers cette fonction (paramètre __path),
// y compris les adresses à plusieurs niveaux (/api/items/EQ-008, /api/me/code…).
import handler from '../server/router.js';
export default handler;
