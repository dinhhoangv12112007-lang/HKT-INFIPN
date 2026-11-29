import { config } from './config.js';
import { createApp } from './app.js';

const app = createApp();

app.listen(config.port, () => {
  console.log(`LOOP Đà Nẵng server running at http://localhost:${config.port}`);
  console.log(
    `SynapseOne integration: ${config.synapseOne.apiKey ? 'CONFIGURED' : 'LOCAL FALLBACK ONLY'} (${config.synapseOne.baseUrl})`
  );
});
