const fs=require('node:fs'),path=require('node:path'),esbuild=require('esbuild');
const out=path.resolve(__dirname,'../android/app/src/main/assets/carelink');
fs.mkdirSync(out,{recursive:true});
const config=JSON.parse(fs.readFileSync(path.resolve(__dirname,'../capacitor.config.json'),'utf8'));
const url=new URL(config.server.url);
if(url.protocol!=='https:'||url.pathname!=='/mobile'||url.username||url.password||url.search||url.hash||url.port)throw Error('Invalid hospital URL');
// Validate once during packaging. Both Android activities use the same compiled origin.
const generated=path.resolve(__dirname,'../build/patient-sdk/generated');
fs.mkdirSync(generated,{recursive:true});
fs.writeFileSync(path.join(generated,'HospitalConfig.java'),`package in.carelink.mobile;
final class HospitalConfig {
    static final String ORIGIN = ${JSON.stringify(url.origin)};
    static final String PATIENT_URL = ${JSON.stringify(url.href)};
}
`);
esbuild.buildSync({absWorkingDir:__dirname,nodePaths:[path.resolve(path.dirname(require.resolve("react/package.json")),"..")],entryPoints:['index.jsx'],bundle:true,minify:true,charset:'utf8',target:'chrome90',
  define:{'process.env.NODE_ENV':'"production"'},outfile:path.join(out,'patient.js'),legalComments:'eof'});
for(const file of ['care-mother.webp','growth-v2.webp','growth-v2.bin'])fs.copyFileSync(path.join(__dirname,'public',file),path.join(out,file));
fs.copyFileSync(path.join(__dirname,'patient.css'),path.join(out,'patient.css'));
fs.writeFileSync(path.join(out,'index.html'),`<!doctype html><html lang="en"><head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'none'">
<title>CareLink</title><link rel="stylesheet" href="patient.css"></head><body><div id="root"></div><script src="patient.js"></script></body></html>`);


