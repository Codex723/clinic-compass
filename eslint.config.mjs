import next from 'eslint-config-next';
const config=[...next,{ignores:['amplify/**','.next/**','public/sw.js']}];
export default config;
