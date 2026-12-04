import { createContext } from 'react';

export const AuthContext = createContext(null);
export const EffectsContext = createContext({ mode: 'static', triggerShatter: () => {} });
