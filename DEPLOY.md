# CPR Smart Glove — Online Deploy (Vercel, free)

Website Vercel par live hai: **https://smart-cpr-glove.vercel.app**

GitHub repo Vercel se connected hai, isliye `main` branch par jo bhi
push hoga, website apne aap update ho jayegi. Kuch aur karne ki
zaroorat nahi.

## Dobara deploy karna ho to
1. vercel.com par GitHub se login karo (free Hobby plan, card nahi lagta).
2. **Add New → Project** → `smart-cpr-glove` repo import karo.
3. Root Directory `./` rakho, Framework Preset **Other** rakho.
4. **Deploy** dabao — `vercel.json` baaki settings khud sambhal lega.

## Notes
- Vercel par WebSocket nahi chalta, isliye glove ka live data MQTT se
  aata hai (dashboard seedha broker se sunta hai). Glove band ho to
  dashboard demo mode me chalta hai.
- Backend API (`/api/*`) serverless function ki tarah chalti hai.
- Local test ke liye: `cd backend && npm install && npm start`,
  phir http://localhost:3000 kholo.
