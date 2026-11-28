import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import * as React from "react";
import { act } from "react";
const dom = new JSDOM('<div id="root"></div>', { url: "http://localhost" });
for (const name of ["window", "document", "Node", "HTMLElement", "HTMLInputElement", "Event", "MouseEvent", "sessionStorage", "localStorage"] as const) Object.defineProperty(globalThis,name,{configurable:true,value:dom.window[name]});
Object.assign(globalThis,{React,IS_REACT_ACT_ENVIRONMENT:true});
const {createRoot}=await import("react-dom/client");
const {SalesReturns}=await import("../src/components/SalesReturns");
const {AuthContext}=await import("../src/hooks/use-auth");
const {connectDatabase}=await import("../src/lib/database-client");
const {defaultCompany}=await import("../src/lib/company");
const invoice={id:"inv",number:"INV-TEST",date:"2026-09-10",dueDate:"2026-09-10",customerId:"c",status:"Confirmed",tax:0,paid:20,notes:"",lines:[{id:"line",productId:"item",productName:"Test item",quantity:2,price:10,discount:0}]};
const data={"neoteric-companies-v1":JSON.stringify([defaultCompany]),"neoteric-invoices-v1":JSON.stringify([invoice])};
let submitted:any;
globalThis.fetch=async(_url,init)=>{
 if(!init?.method)return Response.json({data,revision:1,browserImported:true});
 submitted=JSON.parse(init.body as string);
 const returned={...submitted.args[1],credit:10,refund:10};
 return Response.json({data:{...data,"neoteric-invoices-v1":JSON.stringify([{...invoice,paid:10,returns:[returned]}])},revision:2,result:{invoiceId:invoice.id,...returned}});
};
await connectDatabase();
const root=createRoot(document.getElementById("root")!);
async function input(element:HTMLInputElement,value:string){await act(async()=>{Object.getOwnPropertyDescriptor(dom.window.HTMLInputElement.prototype,"value")!.set!.call(element,value);element.dispatchEvent(new Event("input",{bubbles:true}));});}
try{
 await act(async()=>root.render(<AuthContext.Provider value={{id:1,username:"test",role:"staff",companyId:"default"}}><SalesReturns/></AuthContext.Provider>));
 const select=document.querySelector("select")!;
 await act(async()=>{select.value="inv";select.dispatchEvent(new Event("change",{bubbles:true}));});
 await input(document.querySelector('input[type="number"]')!,"1");
 await input(document.querySelector('input[required]')!,"Damaged item");
 await act(async()=>document.querySelector<HTMLInputElement>('input[type="checkbox"]')!.click());
 const button=[...document.querySelectorAll("button")].find(b=>b.textContent==="Confirm return and record refund")!;
 assert.equal(button.disabled,false);
 await act(async()=>button.click());
 assert.equal(submitted.command,"recordSalesReturn");
 assert.equal(submitted.args[1].lines[0].restock,false);
 assert.match(document.body.textContent!,/Return saved/);
 assert.match(document.body.textContent!,/1 damaged/);
 console.log("PASS: select sold invoice, damaged quantity, record refund, and return history UI.");
}finally{await act(async()=>root.unmount());dom.window.close();}
