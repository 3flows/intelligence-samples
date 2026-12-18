import { Intelligence } from '@3flows/intelligence';
import './account.js';
import './help-center.js';
import './orders.js';
import './services.js';

await Intelligence.run('./steps/27-who-a-turn-is-for/intelligence.production.yml');
