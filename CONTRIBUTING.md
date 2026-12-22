# Contributing

Issues and pull requests are welcome in English or Chinese（中文也可以）.

## Rules that can't be broken

1. Never add made-up or estimated prices, ratings, crowd levels or opening hours. If nobody confirmed it, the site says so.
2. A visitor's location must never leave the browser when they look for a place.
3. Only use data with a licence that allows it. Google Maps, review sites and blogs are not sources.
4. Tests and screenshots use fictional places only.

## Adding or correcting a paid space

Edit `data/spaces.json`. A space needs an official page that says non-members can book it by the hour or by the day, the page's address in `source`, and the date you checked it in `checked`. Use the Overture place id so that the position is right. Then run `npm run data:import`.

## Tests

Every pull request runs all tests in GitHub Actions: types, lint, unit tests, database tests, and browser tests at 320, 375 and 1280 pixels in both languages. Screenshots are attached to each run. If you change a screen, open them and look.

A bug fix needs a test that fails without the fix.
