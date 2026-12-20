// Antes que React: parchea el DOM para el traductor del navegador.
import './traductor';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
// La fuente se sirve desde el mismo dominio: sin pedirle nada a Google y sin
// esperar una conexión más en celulares lentos. Solo latín y los tres pesos.
import '@fontsource/atkinson-hyperlegible-next/latin-400.css';
import '@fontsource/atkinson-hyperlegible-next/latin-700.css';
import '@fontsource/atkinson-hyperlegible-next/latin-800.css';
import './index.css';
import App from './App.tsx';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
