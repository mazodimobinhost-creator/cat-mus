// Loads the official SoundCloud Widget API (https://developers.soundcloud.com/docs/api/html5-widget).
let promise = null;

export function loadScApi() {
  if (window.SC && window.SC.Widget) return Promise.resolve(window.SC);
  if (promise) return promise;
  promise = new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = 'https://w.soundcloud.com/player/api.js';
    script.async = true;
    script.onload = () => {
      if (window.SC && window.SC.Widget) resolve(window.SC);
      else reject(new Error('SoundCloud API unavailable'));
    };
    script.onerror = () => reject(new Error('SoundCloud API failed to load'));
    document.head.appendChild(script);
    const started = Date.now();
    const poll = setInterval(() => {
      if (window.SC && window.SC.Widget) {
        clearInterval(poll);
        resolve(window.SC);
      } else if (Date.now() - started > 12000) {
        clearInterval(poll);
        reject(new Error('SoundCloud API timeout'));
      }
    }, 400);
  });
  return promise;
}
