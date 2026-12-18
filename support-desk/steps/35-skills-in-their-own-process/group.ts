import { Intelligence } from '@3flows/intelligence';
import './shipping.js';

// The skill group, on its own: TURNS_VERIFY_KEY is the desk's public key (see the README).
await Intelligence.run('./steps/35-skills-in-their-own-process/group.yml');
