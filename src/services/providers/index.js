import { config } from '../../config.js';
import { apiFootballProvider } from './apiFootball.js';
import { demoProvider } from './demo.js';

export const provider = config.provider === 'api-football' && config.apiFootball.key
  ? apiFootballProvider
  : demoProvider;

export const liveData = provider === apiFootballProvider;

export function providerStatus() {
  return {
    ...provider.status(),
    fallbackAvailable: true,
    active: provider.name,
  };
}
