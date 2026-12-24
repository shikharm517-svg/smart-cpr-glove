# CPR Smart Glove — Online Deploy (Render, free)

Dashboard ab deploy-ready hai: server hosting ka `PORT` use karta hai,
frontend WebSocket bhi same host se connect hota hai (ws/wss auto).

## Steps
1. GitHub par ek naya repo banao (e.g. `cpr-smart-glove`) aur ye poora
   folder push karo. `node_modules` push nahi hoga (.gitignore me hai).
2. render.com par free account banao → **New + → Blueprint** →
   apna GitHub repo select karo. `render.yaml` sab settings khud set kar dega.
3. **Apply** dabao. 2-3 minute me site live: `https://cpr-smart-glove.onrender.com`
   (naam alag ho sakta hai, Render jo URL de wahi final hai).

## Notes
- Free plan par site ~15 minute idle ke baad so jaati hai; pehli baar
  khulne me 30-50 second lag sakte hain. Demo mode online bhi chalega.
- ESP32 glove ko online server se jodna hai to firmware me server host
  Render wala domain aur port 443 (wss) karna hoga — local test ke liye
  purana `ws://<laptop-ip>:3000/esp32` hi rakho.
- Custom domain baad me Render Settings → Custom Domains se jud jayega.
