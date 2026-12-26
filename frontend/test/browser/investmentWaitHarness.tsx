import { useState } from "react";
import { createRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { backend } from "../../src/verticals/finance/lib/backend";
import { newDecision, openDecisions, saveDecision } from "../../src/verticals/finance/lib/decisionWorkspace";
import { DecisionWorkspace } from "../../src/verticals/finance/pages/DecisionWorkspace";
import "../../src/index.css";

let now=1_800_000_000_000,calls=0;
Date.now=()=>now;
const pending:(()=>void)[]=[];
backend.chat=async(_message,session='synthetic',signal)=>new Promise((resolve,reject)=>{
  calls++;pending.push(()=>resolve({session,reply:'虚构投研回答',redacted:0,duration_ms:1}));
  signal?.addEventListener('abort',()=>reject(new Error('Synthetic cancellation')),{once:true});
});
localStorage.setItem('bb-investment-llm',JSON.stringify({provider:'fixture',model:'synthetic',baseURL:'https://invalid.example',apiKey:'SYNTHETIC'}));
Object.assign(window,{check:{advance:(ms:number)=>{now+=ms;},calls:()=>calls,finish:(index:number)=>pending[index]?.()}});
function Harness(){
  const [visible,setVisible]=useState(true);
  return <MemoryRouter><button id="switch-column" onClick={()=>setVisible(value=>!value)}>切换栏目</button>{visible&&<DecisionWorkspace/>}</MemoryRouter>;
}
async function main(){
  const db=await openDecisions();
  for(const [index,id]of ['a','b'].entries()){
    const decision=newDecision(index+1,id);
    await saveDecision(db,{...decision,title:'虚构卡'+id.toUpperCase(),markets:[]});
  }
  db.close();
  createRoot(document.getElementById('root')!).render(<Harness/>);
}
void main();
