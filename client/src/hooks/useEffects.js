import { useContext } from 'react';
import { EffectsContext } from '../context/contexts.js';

export function useEffects() {
  return useContext(EffectsContext);
}
