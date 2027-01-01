import { render } from 'preact';
import { App } from './ui/App.tsx';
import './ui/style.css';

render(<App />, document.querySelector('#app')!);

// Only the Android app keeps a copy of the game, so that it starts without a connection.
// Asking for the update saves a new version right away, and not at some later visit.
if (navigator.userAgent.includes('AscensionApp')) {
  void navigator.serviceWorker?.register('sw.js').then((copy) => copy.update()).catch(() => undefined);
}
