// Hors de Next, « server-only » refuse d'être chargé : les essais sur une vraie base prennent sa version vide.
import Module from "node:module";

const resolve = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  const file = resolve.call(this, request, ...rest);
  return request === "server-only" ? file.replace(/index\.js$/, "empty.js") : file;
};
