import {spawn} from 'node:child_process';
import {resolve} from 'node:path';

// Load the root configuration without passing Node's --env-file flag to Next.
// Next propagates execArgv to workers, where that flag is not a NODE_OPTIONS option.
try{process.loadEnvFile(resolve('.env'));}catch(error){if(error.code!=='ENOENT')throw error;}
const args=process.argv.slice(2);
if(['dev','start'].includes(args[0])&&!args.includes('--hostname'))args.push('--hostname',process.env.HOST??'127.0.0.1');
const child=spawn(process.execPath,[resolve('node_modules/next/dist/bin/next'),...args],{stdio:'inherit',env:process.env,windowsHide:true});
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal));
child.on('error',error=>{console.error(error.message);process.exitCode=1;});
child.on('exit',code=>{process.exitCode=code??1;});
