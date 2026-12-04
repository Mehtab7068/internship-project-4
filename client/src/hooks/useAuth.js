import { useContext } from 'react';
import { AuthContext } from '../context/contexts.js';

export function useAuth() {
  return useContext(AuthContext);
}
