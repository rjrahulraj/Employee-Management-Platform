import { createApp } from '../../src/app.js';
import request from 'supertest';

export const app = createApp();
export const api = request(app);
