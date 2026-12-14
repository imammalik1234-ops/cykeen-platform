import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { DesignSystemPreview } from './design-system-preview';
import '@/styles/globals.css';
import './design-system-preview.css';

if (!import.meta.env.DEV || import.meta.env.MODE !== 'design-preview') {
  throw new Error('CYKEEN_COMPONENT_SHOWCASE_ONLY: development preview mode required');
}
const root = document.getElementById('root');
if (!root) throw new Error('Missing preview root');
createRoot(root).render(
  <StrictMode>
    <DesignSystemPreview />
  </StrictMode>,
);
