// Rebuild the isolated, local packet-copy worker. No runtime CDN.
const path=require('node:path');
const fs=require('node:fs');
const out=path.resolve(__dirname,'../extension');
const source='https://registry.npmjs.org/mediabunny/-/mediabunny-1.66.8.tgz';
const notice='Mediabunny 1.66.8, Copyright (c) 2026-present, Vanilagy and contributors';
const license=fs.readFileSync(path.resolve(__dirname,'node_modules/mediabunny/LICENSE'),'utf8');
require('esbuild').buildSync({
  entryPoints:[path.resolve(__dirname,'remux-entry.js')],outfile:path.join(out,'media-remux.js'),
  bundle:true,format:'iife',platform:'browser',target:'chrome148',minify:true,legalComments:'none',
  banner:{js:'/*! '+notice+'\n * Mozilla Public License 2.0. See MEDIABUNNY-LICENSE.txt.\n * Source: '+source+'\n */'}
});
fs.writeFileSync(path.join(out,'MEDIABUNNY-LICENSE.txt'),notice+'\nUnmodified library source: '+source+'\n\n'+license);
