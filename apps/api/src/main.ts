import { Logger } from '@nestjs/common';
import { createApp } from './bootstrap.js';

const { app, config } = await createApp();
if (config.env.API_HOST) await app.listen(config.env.API_PORT, config.env.API_HOST);
else await app.listen(config.env.API_PORT);
Logger.log(`RSHUB API listening on ${config.env.API_HOST ?? '0.0.0.0'}:${config.env.API_PORT}${config.isDev ? ' (docs: /api/docs)' : ''}`, 'Bootstrap');
