# Web client

- The web client lives in `web/` and is built with Vite. It calls the API with relative URLs such as `/assets`.
- Web tests are Playwright tests under `web/tests/`. Playwright's `webServer` starts the Vite dev server. The tests do not start the API: they stub it with `page.route`, and assert the request the client sent.
- `npm test` in `web/` runs the Playwright tests.
