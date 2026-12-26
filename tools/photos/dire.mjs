const [,,port,expr]=process.argv;const p=(await(await fetch(`http://127.0.0.1:${port}/json`)).json()).find(p=>p.type==='page'&&p.url.startsWith('http'));
const ws=new WebSocket(p.webSocketDebuggerUrl);await new Promise(r=>ws.onopen=r);ws.onmessage=e=>{const m=JSON.parse(e.data);console.log(JSON.stringify(m.result?.result?.value??m.result?.exceptionDetails?.exception?.description??m,null,1));process.exit(0)};
ws.send(JSON.stringify({id:1,method:'Runtime.evaluate',params:{expression:expr,awaitPromise:true,returnByValue:true}}));
