// Vercel serverless entry — poora Express app yahan se export hota hai,
// taaki /api/* wale routes Vercel par bhi chalein (login, status waghera).
// Note: WebSocket Vercel par nahi chalta, isliye dashboard wahan
// browser ke andar wala demo mode use karta hai (frontend/js/app.js).
module.exports = require('../backend/index.js');
