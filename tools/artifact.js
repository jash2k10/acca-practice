// Variant for hosts that block downloads and set their own content security policy.
const fs=require('fs'),path=require('path');let s=fs.readFileSync(path.join(__dirname,'../dist/index.html'),'utf8');
const r=(a,b)=>{if(s.split(a).length!==2)throw Error('expected one match: '+a);s=s.replace(a,()=>b)};
r('const DOWNLOADS = true;','const DOWNLOADS = false;');
const m=s.match(/<meta http-equiv="Content-Security-Policy"[^>]*>\n?/);if(!m)throw Error('no CSP');s=s.replace(m[0],'');
r('<title>Working Papers</title>','<title>Working Papers: ACCA SBL practice</title>\n<meta name="claude:search" content="Interactive practice site for the ACCA Strategic Business Leader exam. The learner reads chapters and concept cards, answers questions with detailed explanations, writes case answers and sits a timed mock. Calm green and white study tool, also known as a question bank or revision app.">');
fs.writeFileSync(process.argv[2],s);
