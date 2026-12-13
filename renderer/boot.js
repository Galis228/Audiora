'use strict';
/* Starts the app once every script is loaded. */
init().catch((e) => {
  console.error(e);
  document.body.classList.add('ready');
  toast(`Audiora: ${e && e.message ? e.message : e}`);
});
