import { port } from './config.js';
import { createApp } from './http/app.js';

createApp().listen(port, () => {
  console.log(`Group 38 server listening at http://localhost:${port}`);
});
