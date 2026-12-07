# ZoneGlance

Live heart rate zones from your watch or chest strap, readable at a glance.

ZoneGlance connects to any standard Bluetooth heart rate monitor, including Garmin watches with
Broadcast Heart Rate turned on. It shows your heart rate in large type, colours the whole screen by
zone, and tracks time in each zone. Zones can be based on % of max HR, % of heart rate reserve,
% of lactate threshold, or BPM, to match your watch's settings.

**Try it in a browser:** https://benvickers68.github.io/Live-Garmin-HR-Zone/
(Chrome on a computer, or the Bluefy browser on iPhone. Safari doesn't support Bluetooth.)

ZoneGlance is for fitness use only. It isn't a medical device.

## Development

Built with [Expo](https://expo.dev). Bluetooth needs a development build; it doesn't work in Expo Go.

```bash
npm install
npx expo start --web    # browser version
npx expo run:ios        # iPhone (needs Xcode)
```

Pushing to `main` publishes the browser version to GitHub Pages.
