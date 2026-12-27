// `npm run demo`: the whole app with made-up people, to click through.
import { startApp } from "./harness.js";

const app = await startApp({ quiet: false });
for (const [who, path] of [["delegate", "/be-delegate"], ["organizer", "/be-organizer"], ["helper", "/be-helper"]]) app.wca.on(path, who);
console.log(`\nForm:  ${app.base}/?c=TestCubeOpen\nStaff: ${app.base}/staff\nSign in as someone else: open http://127.0.0.1:8790/be-helper, /be-organizer or /be-delegate, then sign in again.
Messages for Discord: http://127.0.0.1:8790/messages
Press Ctrl+C to stop.\n`);
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => { app.stop(); process.exit(); });
