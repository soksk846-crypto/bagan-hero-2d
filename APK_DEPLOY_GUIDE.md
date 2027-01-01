# ပုဂံသူရဲကောင်း 2D — Online Deploy & APK Guide (v21.1)

## 1. Online Server တင်နည်း (Render.com — အခမဲ့)
1. ဤ ZIP ကို ဖြည်ပြီး GitHub Repository အသစ်တစ်ခုထဲ တင်ပါ။
2. **https://render.com** မှာ Account ဖွင့်ပြီး **New → Blueprint** (သို့) **Web Service** → GitHub Repo ရွေးပါ။
3. `render.yaml` ပါပြီးသားဖြစ်လို့ Setting အလိုအလျောက် ပြည့်ပါမည် — Deploy နှိပ်ပါ။
4. ရလာသော `https://bagan-hero-2d.onrender.com` Link ကို ဖွင့်ဆော့ရင် **`🟢 Online`** ဖြစ်ပါမည်။

## 2. WiFi / Hotspot ဆော့နည်း (Termux / PC)
```bash
npm install
npm start
```
တစ်အိမ်တည်း/တစ် Hotspot တည်းရှိ Chrome မှာ `http://<IP>:3000` ဖွင့်ဆော့ပါ → **`🟠 WiFi`** ဖြစ်ပါမည်။

## 3. APK ထုတ်နည်း — နည်း ၁ (PWABuilder, ကုဒ်မရေးဘဲ အမြန်ဆုံး)
1. အပေါ်က `https://...onrender.com` Link ကို **https://www.pwabuilder.com** မှာ ထည့်ပါ။
2. **Package for Stores → Android** ရွေးပါ။
3. Package ID: `com.baganhero.rpg` • Name: `ပုဂံသူရဲကောင်း 2D` • Orientation: `landscape`
4. `.apk` / `.aab` Download ဆွဲပြီး ဖုန်းထဲ ထည့်ဆော့နိုင်ပါပြီ။

## 4. APK ထုတ်နည်း — နည်း ၂ (Capacitor + Android Studio)
```bash
npm install @capacitor/core @capacitor/cli @capacitor/android
npx cap add android
npx cap copy android
npx cap open android
```
Android Studio ထဲမှာ `AndroidManifest.xml` ထဲ `android:screenOrientation="landscape"` ထည့်ပြီး **Build → Build Bundle(s) / APK(s) → Build APK(s)** နှိပ်ပါ။
*(Owner PIN: `solo951@` — `Settings` ခေါင်းစဉ်ကို ၅ ခါ ဆက်နှိပ်ပြီး ဖွင့်ပါ)*
