# UAE Daily

Free, non-commercial UAE daily information page: Dubai gold rate, AED currency converter, prayer times, petrol prices, weather, official service links, a private expiry reminder and a Malayalam guide.

Live at https://uaedaily.net/

The saved figures (gold, petrol and fallback currency and weather) live in the `const D = { ... };` block near the top of the main script in `index.html`. A GitHub Actions workflow (`.github/workflows/update-data.yml`) refreshes them several times a day, mostly between 5 and 10 AM Dubai time, then rebuilds the topic pages and sitemap.

The site is hosted on GitHub Pages, which publishes changes to `main`. The domain is set in `CNAME`.
