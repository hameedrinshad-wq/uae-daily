# UAE Daily

Free, non-commercial UAE daily information page: Dubai gold rate, AED currency converter, prayer times, petrol prices, weather, official service links, a private expiry reminder and a Malayalam guide.

Live at https://uaedaily.netlify.app/

The saved figures (gold, petrol and fallback currency and weather) live in the `const D = { ... };` block near the top of the main script in `index.html`. They are updated twice a day by a scheduled task; Netlify publishes every change to `main` automatically.
